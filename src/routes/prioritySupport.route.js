import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { bulkDeletePrioritySupportTickets, bulkUpdatePrioritySupportTicketStatus, createPrioritySupportTicket, deletePrioritySupportTicket, getAllPrioritySupportTickets, getPrioritySupportTickets, replyToPrioritySupportTicket, updatePrioritySupportTicketStatus } from "../controllers/prioritySupport.controller.js";


const prioritySupportRouter = Router();


prioritySupportRouter.post("/create-support-ticket", protect(["Escort"]), createPrioritySupportTicket);
prioritySupportRouter.get("/my-support-ticket", protect(["Escort"]), getPrioritySupportTickets);
prioritySupportRouter.get("/get-all-tickets", protect(["Admin"]), getAllPrioritySupportTickets);
prioritySupportRouter.patch("/admin-reply-ticket", protect(["Admin"]), replyToPrioritySupportTicket);
prioritySupportRouter.patch("/update-ticket-status", protect(["Admin"]), updatePrioritySupportTicketStatus);
prioritySupportRouter.delete("/delete-ticket", protect(["Admin"]), deletePrioritySupportTicket);

// Bulk operations - Admin only
prioritySupportRouter.patch("/bulk-update-ticket-status", protect(["Admin"]), bulkUpdatePrioritySupportTicketStatus);
prioritySupportRouter.delete("/bulk-delete-ticket", protect(["Admin"]), bulkDeletePrioritySupportTickets);

export default prioritySupportRouter;