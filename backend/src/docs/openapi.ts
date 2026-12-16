export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Social Media Platform API",
    version: "1.0.0",
    description:
      "REST API for the Socially application. Registration requires email verification; login returns a JWT for `Authorization: Bearer <token>` and sets an HttpOnly `social_access_token` cookie for browser sessions.",
  },
  servers: [
    {
      url: "/",
      description: "Current host",
    },
  ],
  tags: [
    { name: "System", description: "Service status and health" },
    { name: "Authentication", description: "Account and session endpoints" },
    { name: "Profiles", description: "User profile and account role management" },
    { name: "Posts", description: "Create photo and video posts and view the feed" },
    { name: "Uploads", description: "Signed direct media uploads" },
    { name: "Search", description: "Search public profiles and posts" },
  ],
  paths: {
    "/": {
      get: {
        tags: ["System"],
        summary: "Get API welcome message",
        responses: {
          "200": {
            description: "API welcome message",
            content: {
              "text/html": {
                schema: { type: "string" },
                example: "Welcome to Social Media Platform API",
              },
            },
          },
        },
      },
    },
    "/api/health": {
      get: {
        tags: ["System"],
        summary: "Check API health",
        responses: {
          "200": {
            description: "API is running",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/HealthResponse" },
                example: {
                  success: true,
                  message: "Social Media Platform API is running!",
                  timestamp: "2026-11-25T06:30:00.000Z",
                },
              },
            },
          },
        },
      },
    },
    "/api/auth/register": {
      post: {
        tags: ["Authentication"],
        summary: "Register an account",
        description:
          "Creates a pending account and sends a six-digit email verification code. Registration does not start a session. The code expires after 10 minutes. Passwords must be 8 to 20 characters.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterRequest" },
              example: {
                fullName: "Taylor Sample",
                username: "taylor.sample",
                email: "taylor@example.com",
                dateOfBirth: "1990-05-12",
                password: "Passw0rd!",
                confirmPassword: "Passw0rd!",
                termsAccepted: true,
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Video post is visible while optimization continues in the background",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["success", "message", "data"],
                  properties: {
                    success: { type: "boolean" },
                    message: { type: "string" },
                    data: {
                      type: "object",
                      required: ["post", "processingStatus"],
                      properties: {
                        post: { $ref: "#/components/schemas/Post" },
                        processingStatus: { type: "string", enum: ["UPLOADING", "VALIDATING", "PROCESSING", "READY", "FAILED"] },
                      },
                    },
                  },
                },
              },
            },
          },
          "202": {
            description: "Pending account created; email verification is required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/EmailVerificationResponse" },
              },
            },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
          "409": { $ref: "#/components/responses/ConflictError" },
          "413": { $ref: "#/components/responses/PayloadTooLarge" },
          "429": { $ref: "#/components/responses/RateLimitError" },
          "503": { $ref: "#/components/responses/ServiceUnavailableError" },
          "500": { $ref: "#/components/responses/ServerError" },
        },
      },
    },
    "/api/auth/verify-email": {
      post: {
        tags: ["Authentication"],
        summary: "Verify a registration email",
        description: "Checks a six-digit code. Codes expire after 10 minutes and allow five attempts.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/VerifyEmailRequest" } } },
        },
        responses: {
          "200": { description: "Email verified; the user can now sign in" },
          "400": { $ref: "#/components/responses/ValidationError" },
          "429": { $ref: "#/components/responses/RateLimitError" },
          "503": { $ref: "#/components/responses/ServiceUnavailableError" },
        },
      },
    },
    "/api/auth/resend-email-otp": {
      post: {
        tags: ["Authentication"],
        summary: "Resend a registration verification code",
        description: "Applies a 60-second per-account cooldown and returns the same accepted response for unknown, already verified, or cooling-down email addresses.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/ForgotPasswordRequest" } } },
        },
        responses: {
          "202": { description: "Request accepted" },
          "400": { $ref: "#/components/responses/ValidationError" },
          "429": { $ref: "#/components/responses/RateLimitError" },
        },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Log in",
        description:
          "Accepts a registered username or email address with the account password, returns a JWT access token, and sets the HttpOnly authentication cookie. Passwords must be 8 to 20 characters. Setting `rememberMe` to true extends the session to 30 days; otherwise it is a browser-session cookie.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
              example: {
                identifier: "taylor.sample",
                password: "Passw0rd!",
                rememberMe: false,
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Login successful and session cookie set",
            headers: {
              "Set-Cookie": {
                description:
                  "HttpOnly session cookie for browser clients. The response body also contains a JWT for Bearer authentication.",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AuthResponse" },
              },
            },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": {
            description: "Age restriction or email verification required",
            content: { "application/json": {
              schema: { $ref: "#/components/schemas/ErrorResponse" },
              example: {
                success: false,
                message: "Email verification required. Verify your email before signing in.",
                data: { email: "taylor@example.com" },
              },
            } },
          },
          "413": { $ref: "#/components/responses/PayloadTooLarge" },
          "429": { $ref: "#/components/responses/RateLimitError" },
          "500": { $ref: "#/components/responses/ServerError" },
        },
      },
    },
    "/api/auth/forgot-password": {
      post: {
        tags: ["Authentication"],
        summary: "Request a password reset email",
        description:
          "Requests a short-lived reset link using a username or email address. Returns 404 when no matching account is registered. Individual message delivery failures are logged without exposing provider details.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ForgotPasswordRequest" },
              example: { identifier: "taylor.sample" },
            },
          },
        },
        responses: {
          "202": {
            description: "Reset request accepted",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PasswordResetResponse" },
              },
            },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "404": {
            description: "No account is registered for this username or email address",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
                example: { success: false, message: "Account not found", data: null },
              },
            },
          },
          "429": { $ref: "#/components/responses/RateLimitError" },
          "503": { $ref: "#/components/responses/ServiceUnavailableError" },
          "500": { $ref: "#/components/responses/ServerError" },
        },
      },
    },
    "/api/auth/reset-password": {
      post: {
        tags: ["Authentication"],
        summary: "Reset a password with an emailed token",
        description:
          "The reset token is single-use and expires after 15 minutes. Passwords must be 8 to 20 characters and no more than 72 UTF-8 bytes.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ResetPasswordRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Password changed successfully",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PasswordResetResponse" },
              },
            },
          },
          "400": {
            description: "Invalid or expired reset token, or validation failure",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "429": { $ref: "#/components/responses/RateLimitError" },
          "500": { $ref: "#/components/responses/ServerError" },
        },
      },
    },
    "/api/auth/logout": {
      post: {
        tags: ["Authentication"],
        summary: "Log out",
        description:
          "Clears the browser's authentication cookie. Authentication is not required.",
        responses: {
          "200": {
            description: "Session cookie cleared",
            headers: {
              "Set-Cookie": {
                description: "Expires the `social_access_token` cookie.",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LogoutResponse" },
                example: {
                  success: true,
                  message: "Logged out successfully",
                  data: null,
                },
              },
            },
          },
        },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Authentication"],
        summary: "Get the current authenticated user",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        responses: {
          "200": {
            description: "Authenticated user's public profile",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CurrentUserResponse" },
              },
            },
          },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
          "500": { $ref: "#/components/responses/ServerError" },
        },
      },
    },
    "/api/search": {
      get: {
        tags: ["Search"],
        summary: "Search people and posts",
        description:
          "Searches profile usernames and names, plus active post titles, captions, and hashtags.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        parameters: [
          {
            name: "q",
            in: "query",
            required: true,
            schema: { type: "string", minLength: 2, maxLength: 80 },
          },
        ],
        responses: {
          "200": {
            description: "Matching people and posts",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["success", "message", "data"],
                  properties: {
                    success: { type: "boolean", example: true },
                    message: { type: "string", example: "Search completed" },
                    data: {
                      type: "object",
                      required: ["users", "posts"],
                      properties: {
                        users: {
                          type: "array",
                          items: {
                            type: "object",
                            required: ["id", "username", "fullName"],
                            properties: {
                              id: { type: "string" },
                              username: { type: "string" },
                              fullName: { type: "string" },
                            },
                          },
                        },
                        posts: {
                          type: "array",
                          items: { $ref: "#/components/schemas/Post" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
        },
      },
    },
    "/api/users/profile": {
      get: {
        tags: ["Profiles"],
        summary: "Get logged-in user's profile",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        responses: {
          "200": {
            description: "Profile fetched successfully",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ProfileResponse" } } },
          },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
          "500": { $ref: "#/components/responses/ServerError" },
        },
      },
      put: {
        tags: ["Profiles"],
        summary: "Update logged-in user's full name, username, and bio",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/ProfileUpdateRequest" } } },
        },
        responses: {
          "200": {
            description: "Profile updated successfully",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ProfileResponse" } } },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
          "409": { $ref: "#/components/responses/ConflictError" },
        },
      },
    },
    "/api/users/roles": {
      patch: {
        tags: ["Profiles"],
        summary: "Update logged-in user's account roles",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/RoleUpdateRequest" } } },
        },
        responses: {
          "200": {
            description: "Account type updated successfully",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ProfileResponse" } } },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
        },
      },
    },
    "/api/uploads/signature": {
      post: {
        tags: ["Uploads"],
        summary: "Create a signed Cloudinary upload",
        description:
          "Returns a short-lived signed upload configuration for the authenticated user's media folder. Upload the media directly to Cloudinary, then submit its secure URL and public ID to the relevant API endpoint.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["purpose"],
                properties: {
                  purpose: {
                    type: "string",
                    enum: ["post-image", "post-video", "profile-photo"],
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Signed upload configuration",
            content: { "application/json": { schema: { type: "object" } } },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
          "503": { $ref: "#/components/responses/ServiceUnavailableError" },
        },
      },
    },
    "/api/users/profile/photo": {
      post: {
        tags: ["Profiles"],
        summary: "Upload or replace profile photo",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["mediaUrl", "mediaPublicId"],
                properties: {
                  mediaUrl: { type: "string", format: "uri" },
                  mediaPublicId: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Profile photo uploaded successfully",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ProfileResponse" } } },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "403": { $ref: "#/components/responses/AgeRestrictionError" },
        },
      },
    },
    "/api/posts": {
      get: {
        tags: ["Posts"],
        summary: "Get the latest posts",
        description: "Returns up to 50 recent posts with their author details.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        responses: {
          "200": {
            description: "Post feed",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PostFeedResponse" },
              },
            },
          },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
        },
      },
      post: {
        tags: ["Posts"],
        summary: "Start processing a photo or video post",
        description:
          "Uploads use authenticated Cloudinary storage. The API validates ownership and queues processing; the post enters feeds only after processing succeeds. Images may include a backend-validated crop. Videos accept MP4/MOV up to 500 MB and 300 seconds.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["mediaType", "copyrightConfirmed"],
                properties: {
                  mediaUrl: { type: "string", format: "uri" },
                  mediaPublicId: { type: "string" },
                  mediaItems: {
                    type: "array",
                    minItems: 1,
                    maxItems: 5,
                    description: "One to five uploaded image assets for a carousel post.",
                    items: {
                      type: "object",
                      required: ["mediaUrl", "mediaPublicId"],
                      properties: {
                        mediaUrl: { type: "string", format: "uri" },
                        mediaPublicId: { type: "string" },
                      },
                    },
                  },
                  mediaType: { type: "string", enum: ["image", "video"] },
                  title: { type: "string", maxLength: 100 },
                  caption: { type: "string", maxLength: 2200 },
                  crop: {
                    type: "object",
                    required: ["x", "y", "width", "height", "aspectRatio"],
                    properties: {
                      x: { type: "number", minimum: 0 },
                      y: { type: "number", minimum: 0 },
                      width: { type: "number", exclusiveMinimum: 0 },
                      height: { type: "number", exclusiveMinimum: 0 },
                      aspectRatio: { type: "number", enum: [1, 0.8, 1.91] },
                    },
                  },
                  copyrightConfirmed: { type: "boolean", enum: [true] },
                },
              },
            },
          },
        },
        responses: {
          "202": {
            description: "Upload accepted and queued for media processing",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["success", "message", "data"],
                  properties: {
                    success: { type: "boolean" },
                    message: { type: "string" },
                    data: {
                      type: "object",
                      required: ["id", "processingStatus", "status"],
                      properties: {
                        id: { type: "string" },
                        processingStatus: { type: "string", enum: ["VALIDATING", "FAILED"] },
                        status: { type: "string", enum: ["processing"] },
                      },
                    },
                  },
                },
              },
            },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
        },
      },
    },
    "/api/posts/{postId}/processing": {
      get: {
        tags: ["Posts"],
        summary: "Get processing status for an owned post",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        parameters: [{ name: "postId", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "200": { description: "Current validation, processing, ready, or failed status" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "404": { description: "Post not found" },
        },
      },
    },
    "/api/posts/{postId}/retry": {
      post: {
        tags: ["Posts"],
        summary: "Retry media processing for a failed or stuck owned post",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        parameters: [{ name: "postId", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "202": { description: "Media processing requeued" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "404": { description: "Retryable post upload not found" },
          "503": { description: "Queue unavailable" },
        },
      },
    },
    "/api/posts/{postId}": {
      parameters: [
        {
          name: "postId",
          in: "path",
          required: true,
          schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
        },
      ],
      patch: {
        tags: ["Posts"],
        summary: "Edit a post",
        description:
          "Updates the title and caption of an active post owned by the authenticated user. Video posts can also replace their video with a verified upload; replacement requires copyright confirmation and returns while media processing runs.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  title: { type: "string", minLength: 1, maxLength: 100 },
                  caption: { type: "string", maxLength: 2200 },
                  replacementVideo: {
                    type: "object",
                    description: "Previously uploaded MP4 or MOV asset for replacing the video's media.",
                    required: ["mediaUrl", "mediaPublicId"],
                    properties: {
                      mediaUrl: { type: "string", format: "uri" },
                      mediaPublicId: { type: "string" },
                    },
                  },
                  copyrightConfirmed: {
                    type: "boolean",
                    enum: [true],
                    description: "Required when replacementVideo is provided.",
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Post updated",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PostResponse" },
              },
            },
          },
          "202": {
            description: "Replacement video accepted and processing started.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["success", "message", "data"],
                  properties: {
                    success: { type: "boolean" },
                    message: { type: "string" },
                    data: {
                      type: "object",
                      required: ["post", "processingStatus"],
                      properties: {
                        post: { $ref: "#/components/schemas/Post" },
                        processingStatus: { type: "string", enum: ["VALIDATING", "FAILED"] },
                      },
                    },
                  },
                },
              },
            },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "404": { description: "Post not found" },
        },
      },
      delete: {
        tags: ["Posts"],
        summary: "Delete a post",
        description: "Deletes a post owned by the authenticated user.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        responses: {
          "200": {
            description: "Post deleted",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["success", "message", "data"],
                  properties: {
                    success: { type: "boolean", example: true },
                    message: { type: "string" },
                    data: { type: "null" },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "404": { description: "Post not found" },
        },
      },
    },
    "/api/posts/{postId}/like": {
      parameters: [
        {
          name: "postId",
          in: "path",
          required: true,
          schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
        },
      ],
      put: {
        tags: ["Posts"],
        summary: "Add Heat to a post",
        description: "Adds one Heat from the authenticated user. Repeating this request does not add duplicate Heat.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        responses: {
          "200": {
            description: "Heat added to post",
            content: { "application/json": { schema: { $ref: "#/components/schemas/PostHeatResponse" } } },
          },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "404": { description: "Post not found" },
        },
      },
      delete: {
        tags: ["Posts"],
        summary: "Remove Heat from a post",
        description: "Removes the authenticated user's Heat from the post.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        responses: {
          "200": {
            description: "Heat removed from post",
            content: { "application/json": { schema: { $ref: "#/components/schemas/PostHeatResponse" } } },
          },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
          "404": { description: "Post not found" },
        },
      },
    },
    "/api/posts/explore": {
      get: {
        tags: ["Posts"],
        summary: "Explore all users' posts",
        description:
          "Returns a cursor-paginated feed of image and video posts from all users.",
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 50, default: 20 },
          },
          {
            name: "cursor",
            in: "query",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": {
            description: "Explore feed page",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ExplorePostsResponse" },
              },
            },
          },
          "400": { $ref: "#/components/responses/ValidationError" },
          "401": { $ref: "#/components/responses/UnauthorizedError" },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description:
          "Use the JWT returned by register or login as `Authorization: Bearer <token>`.",
      },
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "social_access_token",
        description:
          "Set by the register or login endpoints. The cookie is HttpOnly and cannot be entered manually in browser JavaScript.",
      },
    },
    schemas: {
      ProfileData: {
        type: "object",
        required: ["_id", "fullName", "username", "email", "profilePhoto", "bio", "roles"],
        properties: {
          _id: { type: "string" },
          fullName: { type: "string", minLength: 2, maxLength: 15 },
          username: { type: "string" },
          email: { type: "string", format: "email" },
          profilePhoto: { type: "string" },
          bio: { type: "string", maxLength: 300 },
          roles: { type: "array", minItems: 1, uniqueItems: true, items: { type: "string", enum: ["fan", "creator"] } },
        },
      },
      ProfileResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string" },
          data: { $ref: "#/components/schemas/ProfileData" },
        },
      },
      PostAuthor: {
        type: "object",
        required: ["id", "username", "fullName", "profilePhoto"],
        properties: {
          id: { type: "string" },
          username: { type: "string" },
          fullName: { type: "string" },
          profilePhoto: { type: "string" },
        },
      },
      Post: {
        type: "object",
        required: [
          "id",
          "title",
          "caption",
          "engagementCredits",
          "isLiked",
          "mediaUrl",
          "mediaType",
          "createdAt",
          "author",
        ],
        properties: {
          id: { type: "string" },
          title: { type: "string", maxLength: 100 },
          caption: { type: "string", maxLength: 2200 },
          engagementCredits: { type: "integer", minimum: 0 },
          isLiked: { type: "boolean" },
          mediaUrl: { type: "string", format: "uri" },
          mediaType: { type: "string", enum: ["image", "video"] },
          mediaItems: {
            type: "array",
            maxItems: 5,
            description: "Processed images in a carousel post, in upload order.",
            items: {
              type: "object",
              required: ["mediaUrl"],
              properties: {
                mediaUrl: { type: "string", format: "uri" },
                profileGridUrl: { type: "string", format: "uri" },
                width: { type: "integer", minimum: 1 },
                height: { type: "integer", minimum: 1 },
                aspectRatio: { type: "number", exclusiveMinimum: 0 },
                format: { type: "string" },
              },
            },
          },
          profileGridUrl: { type: "string", format: "uri" },
          posterUrl: { type: "string", format: "uri" },
          width: { type: "integer", minimum: 1 },
          height: { type: "integer", minimum: 1 },
          aspectRatio: { type: "number", exclusiveMinimum: 0 },
          durationSeconds: { type: "number", minimum: 0 },
          format: { type: "string" },
          processingStatus: { type: "string", enum: ["UPLOADING", "VALIDATING", "PROCESSING", "READY", "FAILED"] },
          createdAt: { type: "string", format: "date-time" },
          author: { $ref: "#/components/schemas/PostAuthor" },
        },
      },
      PostFeedResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Posts fetched successfully" },
          data: {
            type: "array",
            items: { $ref: "#/components/schemas/Post" },
          },
        },
      },
      ExplorePostsResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Explore feed fetched successfully" },
          data: {
            type: "object",
            required: ["posts", "nextCursor"],
            properties: {
              posts: {
                type: "array",
                items: { $ref: "#/components/schemas/Post" },
              },
              nextCursor: { type: "string", nullable: true },
            },
          },
        },
      },
      PostResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Post published successfully" },
          data: { $ref: "#/components/schemas/Post" },
        },
        PostHeatResponse: {
          type: "object",
          required: ["success", "message", "data"],
          properties: {
            success: { type: "boolean", example: true },
            message: { type: "string" },
            data: {
              type: "object",
              required: ["isLiked", "engagementCredits"],
              properties: {
                isLiked: { type: "boolean" },
                engagementCredits: { type: "integer", minimum: 0 },
              },
            },
          },
        },
      },
      ProfileUpdateRequest: {
        type: "object",
        required: ["fullName", "username", "bio"],
        properties: {
          fullName: { type: "string", minLength: 2, maxLength: 15 },
          username: { type: "string", minLength: 3, maxLength: 30 },
          bio: { type: "string", maxLength: 300 },
        },
      },
      RoleUpdateRequest: {
        type: "object",
        required: ["roles"],
        properties: {
          roles: { type: "array", minItems: 1, uniqueItems: true, items: { type: "string", enum: ["fan", "creator"] } },
          contentPolicyConfirmed: { type: "boolean", description: "Required when roles include creator." },
        },
      },
      PublicUser: {
        type: "object",
        required: ["id", "fullName", "username", "email"],
        properties: {
          id: { type: "string", example: "65f1a2b3c4d5e6f789012345" },
          fullName: { type: "string", example: "Taylor Sample" },
          username: { type: "string", example: "taylor.sample" },
          email: { type: "string", format: "email", example: "taylor@example.com" },
        },
      },
      RegisterRequest: {
        type: "object",
        required: [
          "fullName",
          "username",
          "email",
          "dateOfBirth",
          "password",
          "confirmPassword",
          "termsAccepted",
        ],
        properties: {
          fullName: { type: "string", minLength: 2, maxLength: 15 },
          username: {
            type: "string",
            minLength: 3,
            maxLength: 30,
            pattern: "^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$",
            description: "Letters, numbers, dots, and underscores; normalized to lowercase.",
          },
          email: { type: "string", format: "email", maxLength: 254 },
          dateOfBirth: {
            type: "string",
            format: "date",
            description: "Date of birth in YYYY-MM-DD format; future dates and users under 18 are rejected.",
          },
          password: {
            type: "string",
            minLength: 8,
            maxLength: 20,
            description: "Must be 8 to 20 characters and no more than 72 UTF-8 bytes.",
            format: "password",
          },
          confirmPassword: {
            type: "string",
            minLength: 8,
            maxLength: 20,
            format: "password",
          },
          termsAccepted: {
            type: "boolean",
            enum: [true],
            description: "Must be true to accept the current Terms and Conditions and Privacy Policy.",
          },
        },
      },
      VerifyEmailRequest: {
        type: "object",
        required: ["email", "otp"],
        properties: {
          email: { type: "string", format: "email", maxLength: 254 },
          otp: { type: "string", pattern: "^\\d{6}$", example: "012345" },
        },
      },
      EmailVerificationResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string" },
          data: {
            type: "object",
            required: ["emailVerificationRequired"],
            properties: { emailVerificationRequired: { type: "boolean", example: true } },
          },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["identifier", "password"],
        properties: {
          identifier: {
            type: "string",
            maxLength: 254,
            description: "A registered username or email address. The legacy email property is also accepted.",
            example: "taylor.sample",
          },
          password: {
            type: "string",
            minLength: 8,
            maxLength: 20,
            description: "Must be 8 to 20 characters and no more than 72 UTF-8 bytes.",
            format: "password",
          },
          rememberMe: {
            type: "boolean",
            default: false,
            description: "When true, keeps the session for up to 30 days.",
          },
        },
      },
      ForgotPasswordRequest: {
        type: "object",
        required: ["identifier"],
        properties: {
          identifier: { type: "string", description: "Registered username or email address", maxLength: 254 },
        },
      },
      ResetPasswordRequest: {
        type: "object",
        required: ["token", "password", "confirmPassword"],
        properties: {
          token: { type: "string", minLength: 32, maxLength: 128 },
          password: {
            type: "string",
            minLength: 8,
            maxLength: 20,
            description: "Must be 8 to 20 characters and no more than 72 UTF-8 bytes.",
            format: "password",
          },
          confirmPassword: {
            type: "string",
            minLength: 8,
            maxLength: 20,
            format: "password",
          },
        },
      },
      PasswordResetResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string" },
          data: { type: "object", nullable: true, example: null },
        },
      },
      HealthResponse: {
        type: "object",
        required: ["success", "message", "timestamp"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string" },
          timestamp: { type: "string", format: "date-time" },
        },
      },
      AuthResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Login successful" },
          data: {
            type: "object",
            required: ["user", "token"],
            properties: {
              user: { $ref: "#/components/schemas/PublicUser" },
              token: {
                type: "string",
                description:
                  "JWT access token. Send it as `Authorization: Bearer <token>` on protected requests.",
              },
            },
          },
        },
      },
      CurrentUserResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Authenticated user" },
          data: {
            type: "object",
            required: ["user"],
            properties: { user: { $ref: "#/components/schemas/PublicUser" } },
          },
        },
      },
      LogoutResponse: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Logged out successfully" },
          data: { type: "object", nullable: true, example: null },
        },
      },
      ErrorResponse: {
        type: "object",
        required: ["success", "message"],
        properties: {
          success: { type: "boolean", example: false },
          message: { type: "string", example: "Invalid username/email or password" },
          data: {
            type: "object",
            description: "Optional contextual data for the client.",
            properties: { email: { type: "string", format: "email" } },
          },
        },
      },
      ValidationErrorResponse: {
        type: "object",
        required: ["success", "message", "errors"],
        properties: {
          success: { type: "boolean", example: false },
          message: { type: "string", example: "Validation failed" },
          errors: {
            type: "array",
            items: {
              type: "object",
              required: ["field", "message"],
              properties: {
                field: { type: "string", example: "email" },
                message: { type: "string", example: "Invalid email" },
              },
            },
          },
        },
      },
    },
    responses: {
      ValidationError: {
        description: "Request body failed validation",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ValidationErrorResponse" },
          },
        },
      },
      ConflictError: {
        description: "Email address or username is already registered",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
          },
        },
      },
      UnauthorizedError: {
        description: "Missing, invalid, or expired authentication",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
          },
        },
      },
      AgeRestrictionError: {
        description: "Account creation or access is restricted to users aged 18 or older",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
            example: {
              success: false,
              message: "You must be at least 18 years old to use Socially.",
            },
          },
        },
      },
      PayloadTooLarge: {
        description: "Request body exceeds the 10 KB limit",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
          },
        },
      },
      RateLimitError: {
        description: "Too many authentication or password reset requests",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
          },
        },
      },
      ServerError: {
        description: "Unexpected server error",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
          },
        },
      },
      ServiceUnavailableError: {
        description: "Required email functionality is not configured or could not be completed",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
          },
        },
      },
    },
  },
} as const;
