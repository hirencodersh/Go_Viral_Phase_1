import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { validateBody } from "../validators/auth.validation";
import { profileUpdateSchema, rolesUpdateSchema } from "../validators/profile.validation";
import {
  followUser,
  getFollowers,
  getFollowing,
  getFollowStatus,
  getProfile,
  getPublicProfile,
  getUserPosts,
  unfollowUser,
  updateProfile,
  updateRoles,
  uploadProfilePhoto,
} from "../controllers/user.controller";

const router = Router();

router.use(authenticate);
router.get("/profile", getProfile);
router.put("/profile", validateBody(profileUpdateSchema), updateProfile);
router.patch("/roles", validateBody(rolesUpdateSchema), updateRoles);
router.post("/profile/photo", uploadProfilePhoto);
router.get("/:userId/profile", getPublicProfile);
router.get("/:userId/posts", getUserPosts);
router.post("/:userId/follow", followUser);
router.delete("/:userId/follow", unfollowUser);
router.get("/:userId/follow-status", getFollowStatus);
router.get("/:userId/followers", getFollowers);
router.get("/:userId/following", getFollowing);

export default router;
