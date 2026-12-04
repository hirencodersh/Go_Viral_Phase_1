import { Router } from "express";
import {
  createPost,
  deletePost,
  getExplorePosts,
  getPost,
  getPosts,
  likePost,
  unlikePost,
  updatePost,
} from "../controllers/post.controller";
import { authenticate } from "../middleware/authenticate";
import { requireCreator } from "../middleware/requireCreator";

const router = Router();

router.use(authenticate);
router.get("/explore", getExplorePosts);
router.get("/", getPosts);
router.put("/:postId/like", likePost);
router.delete("/:postId/like", unlikePost);
router.get("/:postId", getPost);
router.post("/", requireCreator, createPost);
router.patch("/:postId", updatePost);
router.delete("/:postId", deletePost);

export default router;
