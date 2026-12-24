import { Router } from "express";
import {
  createPost,
  deletePost,
  firePost,
  getExplorePosts,
  getPost,
  getPostProcessingStatus,
  getPosts,
  likePost,
  unlikePost,
  updatePost,
  retryPostProcessing,
  signalVideoWatch,
} from "../controllers/post.controller";
import { authenticate } from "../middleware/authenticate";
import { requireCreator } from "../middleware/requireCreator";
import { fireRateLimit } from "../middleware/fireRateLimit";
import { watchRateLimit } from "../middleware/watchRateLimit";

const router = Router();

router.use(authenticate);
router.get("/explore", getExplorePosts);
router.get("/", getPosts);
router.get("/:postId/processing", getPostProcessingStatus);
router.post("/:postId/retry", retryPostProcessing);
router.put("/:postId/like", likePost);
router.delete("/:postId/like", unlikePost);
router.post("/:postId/fire", fireRateLimit, firePost);
router.post("/:postId/watch", watchRateLimit, signalVideoWatch);
router.get("/:postId", getPost);
router.post("/", requireCreator, createPost);
router.patch("/:postId", updatePost);
router.delete("/:postId", deletePost);

export default router;
