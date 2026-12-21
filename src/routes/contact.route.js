import { Router } from "express";
import {
  bulkDeleteContacts,
  bulkUpdateContactStatus,
  createContact,
  deleteContact,
  getAllContacts,
  replyContact,
  updateContactStatus,
} from "../controllers/contact.controller.js";

const contactRouter = Router();

contactRouter.post("/create-contact", createContact);
contactRouter.get("/all-contact", getAllContacts);
contactRouter.patch("/update-contact-status/:id", updateContactStatus);
contactRouter.patch("/reply-contact/:id", replyContact);
contactRouter.delete("/delete-contact/:id", deleteContact);

// Bulk operations
contactRouter.patch("/bulk-update-contact-status", bulkUpdateContactStatus);
contactRouter.delete("/bulk-delete-contact", bulkDeleteContacts);

export default contactRouter;
