import { Router } from "express";
import { createMediaUploadSignature } from "../controllers/upload.controller";
import { authenticate } from "../middleware/authenticate";

const router = Router();

router.use(authenticate);
router.post("/signature", createMediaUploadSignature);

export default router;
