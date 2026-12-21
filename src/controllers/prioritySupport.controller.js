import mongoose from "mongoose";
import AdminModel from "../models/adminModel.js";
import EscortModel from "../models/escortModel.js";
import PrioritySupportModel from "../models/prioritySupportModel.js";
import { decrypt } from "../utils/crypto.js";
import { createAndSendNotification } from "../utils/notificationHelper.js";
import { sendPrioritySupportReplyEmail } from "../utils/sendRegistrationNotification.js";

// create contact
export const createPrioritySupportTicket = async (request, response) => {
  try {
    const {
      subject,
      message,
      planName,
      prioritySupport,
      prioritySupportPositioning,
    } = request.body;

    const userId = request?.user?._id;

    if (!subject || !message) {
      return response.status(400).json({
        message: "Subject and Message are required",
        success: false,
        error: true,
      });
    }

    if (!userId) {
      return response.status(401).json({
        message: "Unauthorized access!",
        success: false,
        error: true,
      });
    }

    const escort = await EscortModel.findById(userId);

    if (!escort) {
      return response.status(404).json({
        message: "Escort not found!",
        success: false,
        error: true,
      });
    }

    const existingTicket = await PrioritySupportModel.findOne({
      escortId: userId,
      status: {
        $in: ["pending", "in-progress"],
      },
      isActive: true,
    });

    if (existingTicket) {
      return response.status(409).json({
        message: "You already have an active support ticket.",
        success: false,
        error: true,
        data: existingTicket,
      });
    }

    let mobile = escort.mobile;

    try {
      if (mobile?.startsWith("enc:")) {
        mobile = decrypt(mobile.replace("enc:", ""));
      } else {
        mobile = decrypt(mobile);
      }
    } catch {
      mobile = "";
    }

    // Create Priority Support Ticket
    const ticket = await PrioritySupportModel.create({
      escortId: userId,
      fullname: escort.name,
      mobile: mobile,
      email: escort.email,

      subject,
      message,

      planName: planName ?? "START",
      prioritySupport: prioritySupport ?? false,
      prioritySupportPositioning: prioritySupportPositioning ?? 4,
    });

    const admin = await AdminModel.findOne();
    if (!admin) {
      console.error("❌ Notification skipped: No Admin found in database.");
    } else {
      const load = await createAndSendNotification(request.app, {
        recipientId: admin._id,
        recipientModel: "Admin",
        senderId: ticket.escortId,
        senderModel: "Escort",
        type: "NEW_SUPPORT_TICKET", // Naye ticket creation ke liye specific type
        title: `New Ticket: ${ticket.subject}`,
        message: `${ticket.fullname || "An Advertiser"} created a new ticket under "${ticket.planName || "Support"}": "${ticket.message}"`,
        link: `/dashboard/support-tickets`,
      });
    }

    return response.status(201).json({
      message: "Your ticket has been submitted successfully",
      success: true,
      error: false,
      data: ticket,
    });
  } catch (error) {
    console.log("Ticket submission error ", error);

    return response.status(500).json({
      message: "Your ticket submission has been failed!",
      success: false,
      error: true,
    });
  }
};

// Get my support tickets
export const getPrioritySupportTickets = async (request, response) => {
  try {
    const userId = request?.user?._id;

    if (!userId) {
      return response.status(401).json({
        message: "Unauthorized access!",
        success: false,
        error: true,
      });
    }

    const tickets = await PrioritySupportModel.find({
      escortId: userId,
    }).sort({
      createdAt: -1,
    });

    return response.status(200).json({
      message: "Priority support tickets fetched successfully",
      success: true,
      error: false,
      data: tickets,
    });
  } catch (error) {
    console.log("Fetch priority support tickets error:", error);

    return response.status(500).json({
      message: "Failed to fetch priority support tickets",
      success: false,
      error: true,
    });
  }
};

// Get All Tickets by Status
export const getAllPrioritySupportTickets = async (request, response) => {
  try {
    const {
      search = "",
      status = "all",
      startDate,
      endDate,
      page = 1,
      limit = 10,
    } = request.query;

    const filter = {};

    // Status filter
    if (status !== "all") {
      filter.status = status;
    }

    // Search filter
    if (search.trim()) {
      const searchRegex = new RegExp(
        search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i",
      );

      filter.$or = [
        { fullname: searchRegex },
        { email: searchRegex },
        { mobile: searchRegex },
        { subject: searchRegex },
        { message: searchRegex },
        { planName: searchRegex },
      ];
    }

    // Date range filter
    if (startDate || endDate) {
      filter.createdAt = {};

      if (startDate) {
        const fromDate = new Date(startDate);

        if (isNaN(fromDate.getTime())) {
          return response.status(400).json({
            success: false,
            message: "Invalid start date",
          });
        }

        fromDate.setHours(0, 0, 0, 0);
        filter.createdAt.$gte = fromDate;
      }

      if (endDate) {
        const toDate = new Date(endDate);

        if (isNaN(toDate.getTime())) {
          return response.status(400).json({
            success: false,
            message: "Invalid end date",
          });
        }

        toDate.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = toDate;
      }
    }

    // Pagination
    const currentPage = Math.max(1, Number(page) || 1);
    const perPage = Math.min(100, Math.max(1, Number(limit) || 10));

    const [tickets, totalCount] = await Promise.all([
      PrioritySupportModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((currentPage - 1) * perPage)
        .limit(perPage)
        .lean(),

      PrioritySupportModel.countDocuments(filter),
    ]);

    return response.status(200).json({
      message: "Priority support tickets fetched successfully",
      success: true,
      error: false,
      data: tickets,
      pagination: {
        totalCount,
        currentPage,
        limit: perPage,
        totalPages: Math.ceil(totalCount / perPage),
        hasNextPage: currentPage * perPage < totalCount,
        hasPrevPage: currentPage > 1,
      },
    });
  } catch (error) {
    console.log("Fetch all priority support tickets error:", error);

    return response.status(500).json({
      message: "Failed to fetch priority support tickets",
      success: false,
      error: true,
    });
  }
};

// Admin reply ticket support
export const replyToPrioritySupportTicket = async (request, response) => {
  try {
    const { ticketId, text, status } = request.body;

    const adminId = request.user?._id;

    // Validate required fields
    if (!ticketId || !text?.trim() || !status) {
      return response.status(400).json({
        message: "Ticket ID, reply message and status are required",
        success: false,
        error: true,
      });
    }

    // Validate status
    const allowedStatuses = ["pending", "in-progress", "resolved", "closed"];

    if (!allowedStatuses.includes(status)) {
      return response.status(400).json({
        message: "Invalid ticket status",
        success: false,
        error: true,
      });
    }

    // Find ticket
    const ticket = await PrioritySupportModel.findById(ticketId);

    if (!ticket) {
      return response.status(404).json({
        message: "Support ticket not found",
        success: false,
        error: true,
      });
    }

    if (!ticket.isActive) {
      return response.status(400).json({
        message: "This support ticket is inactive",
        success: false,
        error: true,
      });
    }

    // Add admin reply
    ticket.adminReply.push({
      text: text.trim(),
      sender: "Admin",
      time: new Date().toLocaleString(),
    });

    // Update ticket status
    ticket.status = status;

    // Update reply time
    ticket.repliedAt = new Date();

    // Save ticket
    await ticket.save();

    const mailResponse = await sendPrioritySupportReplyEmail({
      email: ticket.email,
      fullname: ticket.fullname,
      subject: ticket.subject,
      reply: text.trim(),
      status: status,
    });

    if (!mailResponse?.success) {
      return response.status(500).json({
        success: false,
        error: true,
        message: "Support email could not be sent.",
      });
    }

    const escort = await EscortModel.findOne(ticket.escortId);
    if (!escort) {
      console.error("❌ Notification skipped: No Escort found in database.");
    } else {
      const load = await createAndSendNotification(request.app, {
        recipientId: escort._id,
        recipientModel: "Escort",
        senderId: adminId,
        senderModel: "Admin",
        type: "SUPPORT_REPLY", // Support response ke liye specific type
        title: "Support Ticket Reply Received",
        message: `Admin has replied to your ticket "${ticket.subject}": "${ticket?.adminReply?.length > 0 ? ticket.adminReply[ticket.adminReply.length - 1].text : "..."}"`,
        link: `/modeldashboard/support`,
      });
    }

    return response.status(200).json({
      message: "Priority support reply sent successfully",
      success: true,
      error: false,
      data: ticket,
    });
  } catch (error) {
    console.log("Priority support reply error:", error);

    return response.status(500).json({
      message: "Failed to send reply",
      success: false,
      error: true,
    });
  }
};

// Update Status
export const updatePrioritySupportTicketStatus = async (request, response) => {
  try {
    const { ticketId, status } = request.body;

    if (!ticketId || !status) {
      return response.status(400).json({
        message: "Ticket ID and status are required",
        success: false,
        error: true,
      });
    }

    const allowedStatuses = ["pending", "in-progress", "resolved", "closed"];

    if (!allowedStatuses.includes(status)) {
      return response.status(400).json({
        message: "Invalid ticket status",
        success: false,
        error: true,
      });
    }

    const ticket = await PrioritySupportModel.findById(ticketId);

    if (!ticket) {
      return response.status(404).json({
        message: "Support ticket not found",
        success: false,
        error: true,
      });
    }

    ticket.status = status;

    // Closed ticket becomes inactive
    if (status === "closed") {
      ticket.isActive = false;
    }

    await ticket.save();

    return response.status(200).json({
      message: "Ticket status updated successfully",
      success: true,
      error: false,
      data: ticket,
    });
  } catch (error) {
    console.log("Update priority support ticket status error:", error);

    return response.status(500).json({
      message: "Failed to update ticket status",
      success: false,
      error: true,
    });
  }
};

// Delete Ticket
export const deletePrioritySupportTicket = async (request, response) => {
  try {
    const { ticketId } = request.body;

    if (!ticketId) {
      return response.status(400).json({
        message: "Ticket ID is required",
        success: false,
        error: true,
      });
    }

    const ticket = await PrioritySupportModel.findById(ticketId);

    if (!ticket) {
      return response.status(404).json({
        message: "Support ticket not found",
        success: false,
        error: true,
      });
    }

    await PrioritySupportModel.findByIdAndDelete(ticketId);

    return response.status(200).json({
      message: "Support ticket deleted successfully",
      success: true,
      error: false,
    });
  } catch (error) {
    console.log("Delete priority support ticket error:", error);

    return response.status(500).json({
      message: "Failed to delete support ticket",
      success: false,
      error: true,
    });
  }
};

// Bulk update priority support ticket status
export const bulkUpdatePrioritySupportTicketStatus = async (
  request,
  response,
) => {
  try {
    const { ticketIds, status } = request.body;

    const allowedStatuses = ["pending", "in-progress", "resolved", "closed"];

    if (!Array.isArray(ticketIds) || ticketIds.length === 0) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Please select at least one ticket",
      });
    }

    if (!allowedStatuses.includes(status)) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Invalid ticket status",
      });
    }

    const invalidIds = ticketIds.filter(
      (id) => !mongoose.Types.ObjectId.isValid(id),
    );

    if (invalidIds.length > 0) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "One or more invalid ticket IDs",
        invalidIds,
      });
    }

    const uniqueIds = [...new Set(ticketIds.map(String))];

    const updateFields = { status };

    // Maintain existing closed-ticket business logic
    if (status === "closed") {
      updateFields.isActive = false;
    }

    const result = await PrioritySupportModel.updateMany(
      {
        _id: { $in: uniqueIds },
      },
      {
        $set: updateFields,
      },
    );

    return response.status(200).json({
      success: true,
      error: false,
      message: "Selected priority support tickets updated successfully",
      data: {
        requestedCount: uniqueIds.length,
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount,
      },
    });
  } catch (error) {
    console.log("Bulk priority support status update error:", error);

    return response.status(500).json({
      success: false,
      error: true,
      message: error.message,
    });
  }
};

// Bulk delete priority support tickets
export const bulkDeletePrioritySupportTickets = async (request, response) => {
  try {
    const { ticketIds } = request.body;

    if (!Array.isArray(ticketIds) || ticketIds.length === 0) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Please select at least one ticket",
      });
    }

    const invalidIds = ticketIds.filter(
      (id) => !mongoose.Types.ObjectId.isValid(id),
    );

    if (invalidIds.length > 0) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "One or more invalid ticket IDs",
        invalidIds,
      });
    }

    const uniqueIds = [...new Set(ticketIds.map(String))];

    const result = await PrioritySupportModel.deleteMany({
      _id: { $in: uniqueIds },
    });

    return response.status(200).json({
      success: true,
      error: false,
      message: "Selected priority support tickets deleted successfully",
      data: {
        requestedCount: uniqueIds.length,
        deletedCount: result.deletedCount,
      },
    });
  } catch (error) {
    console.log("Bulk priority support delete error:", error);

    return response.status(500).json({
      success: false,
      error: true,
      message: error.message,
    });
  }
};
