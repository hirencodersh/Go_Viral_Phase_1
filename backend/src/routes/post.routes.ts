import { Router } from "express";
import {
  createPost,
  deletePost,
  getExplorePosts,
  getPosts,
  updatePost,
} from "../controllers/post.controller";
import { authenticate } from "../middleware/authenticate";
import { requireCreator } from "../middleware/requireCreator";

const router = Router();

router.use(authenticate);
router.get("/explore", getExplorePosts);
router.get("/", getPosts);
router.post("/", requireCreator, createPost);
router.patch("/:postId", updatePost);
router.delete("/:postId", deletePost);

export default router;
