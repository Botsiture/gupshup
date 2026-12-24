import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  primaryKey,
  index,
  uniqueIndex,
  jsonb,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (n: string) => timestamp(n, { withTimezone: true }).notNull().defaultNow();

export type UserSettings = {
  allowComments?: boolean;
  allowTags?: boolean;
  allowStoryReplies?: boolean;
  allowSharing?: boolean;
  storyAudience?: "everyone" | "close_friends";
  notifyLikes?: boolean;
  notifyComments?: boolean;
  notifyFollows?: boolean;
  notifyStoryLikes?: boolean;
  mutedWords?: string[];
};

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  email: text("email"),
  googleId: text("google_id"),
  bio: text("bio").notNull().default(""),
  website: text("website").notNull().default(""),
  avatarUrl: text("avatar_url"),
  bannerUrl: text("banner_url"),
  isPrivate: boolean("is_private").notNull().default(false),
  isVerified: boolean("is_verified").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
  hideLikes: boolean("hide_likes").notNull().default(false),
  settings: jsonb("settings").$type<UserSettings>().notNull().default({}),
  createdAt: ts("created_at"),
});

const uid = (n: string) => integer(n).notNull().references(() => users.id, { onDelete: "cascade" });

export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(),
  userId: uid("user_id"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const posts = pgTable(
  "posts",
  {
    id: serial("id").primaryKey(),
    userId: uid("user_id"),
    kind: text("kind").notNull().default("post"),
    caption: text("caption").notNull().default(""),
    location: text("location"),
    filter: text("filter").notNull().default("none"),
    commentsOff: boolean("comments_off").notNull().default(false),
    commentsLimited: boolean("comments_limited").notNull().default(false),
    hideLikes: boolean("hide_likes").notNull().default(false),
    isPinned: boolean("is_pinned").notNull().default(false),
    shareCount: integer("share_count").notNull().default(0),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: ts("created_at"),
  },
  (t) => [index("posts_user_idx").on(t.userId, t.id), index("posts_kind_idx").on(t.kind, t.id)],
);

const pid = (n: string) => integer(n).notNull().references(() => posts.id, { onDelete: "cascade" });

export const postMedia = pgTable(
  "post_media",
  {
    id: serial("id").primaryKey(),
    postId: pid("post_id"),
    url: text("url").notNull(),
    type: text("type").notNull().default("image"),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("post_media_post_idx").on(t.postId)],
);

export const likes = pgTable(
  "likes",
  { userId: uid("user_id"), postId: pid("post_id"), createdAt: ts("created_at") },
  (t) => [primaryKey({ columns: [t.userId, t.postId] }), index("likes_post_idx").on(t.postId)],
);

export const postViews = pgTable(
  "post_views",
  {
    postId: pid("post_id"),
    userId: uid("user_id"),
    sessionId: uuid("session_id").notNull().defaultRandom(),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.sessionId] }), index("post_views_user_idx").on(t.userId), index("post_views_post_idx").on(t.postId)],
);

export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    postId: pid("post_id"),
    userId: uid("user_id"),
    parentId: integer("parent_id"),
    body: text("body").notNull().default(""),
    mediaUrl: text("media_url"),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: ts("created_at"),
  },
  (t) => [index("comments_post_idx").on(t.postId, t.id)],
);

/** Profile bell: notify me when this account posts (Instagram's per-user post alerts). */
export const postAlerts = pgTable(
  "post_alerts",
  {
    userId: uid("user_id"),
    targetId: integer("target_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.targetId] })],
);

export const commentLikes = pgTable(
  "comment_likes",
  {
    userId: uid("user_id"),
    commentId: integer("comment_id").notNull().references(() => comments.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.commentId] })],
);

export const saves = pgTable(
  "saves",
  { userId: uid("user_id"), postId: pid("post_id"), createdAt: ts("created_at") },
  (t) => [primaryKey({ columns: [t.userId, t.postId] })],
);

export const savedAudios = pgTable(
  "saved_audios",
  { userId: uid("user_id"), audioKey: text("audio_key").notNull(), createdAt: ts("created_at") },
  (t) => [primaryKey({ columns: [t.userId, t.audioKey] }), index("saved_audios_user_created_idx").on(t.userId, t.createdAt)],
);

export const notInterestedPosts = pgTable(
  "not_interested_posts",
  { userId: uid("user_id"), postId: pid("post_id"), createdAt: ts("created_at") },
  (t) => [primaryKey({ columns: [t.userId, t.postId] }), index("not_interested_posts_user_created_idx").on(t.userId, t.createdAt)],
);

export const follows = pgTable(
  "follows",
  {
    followerId: uid("follower_id"),
    followingId: uid("following_id"),
    status: text("status").notNull().default("accepted"),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followingId] }), index("follows_following_idx").on(t.followingId)],
);

export const closeFriends = pgTable(
  "close_friends",
  {
    userId: uid("user_id"),
    friendId: uid("friend_id"),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.friendId] }), index("close_friends_friend_idx").on(t.friendId, t.userId)],
);

export const blocks = pgTable(
  "blocks",
  { blockerId: uid("blocker_id"), blockedId: uid("blocked_id"), createdAt: ts("created_at") },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })],
);

export const mutes = pgTable(
  "mutes",
  { userId: uid("user_id"), mutedId: uid("muted_id"), createdAt: ts("created_at") },
  (t) => [primaryKey({ columns: [t.userId, t.mutedId] })],
);

export const favorites = pgTable(
  "favorites",
  { userId: uid("user_id"), favoriteId: uid("favorite_id"), createdAt: ts("created_at") },
  (t) => [primaryKey({ columns: [t.userId, t.favoriteId] })],
);

export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  reporterId: uid("reporter_id"),
  targetType: text("target_type").notNull(),
  targetId: integer("target_id").notNull(),
  reason: text("reason").notNull().default(""),
  createdAt: ts("created_at"),
});

export const stories = pgTable(
  "stories",
  {
    id: serial("id").primaryKey(),
    userId: uid("user_id"),
    url: text("url").notNull().default(""),
    type: text("type").notNull().default("image"),
    text: text("text").notNull().default(""),
    bg: text("bg").notNull().default(""),
    createdAt: ts("created_at"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("stories_user_idx").on(t.userId, t.id)],
);

export const storyViews = pgTable(
  "story_views",
  {
    storyId: integer("story_id").notNull().references(() => stories.id, { onDelete: "cascade" }),
    userId: uid("user_id"),
    liked: boolean("liked").notNull().default(false),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.storyId, t.userId] })],
);

export const highlights = pgTable("highlights", {
  id: serial("id").primaryKey(),
  userId: uid("user_id"),
  title: text("title").notNull(),
  coverUrl: text("cover_url").notNull().default(""),
  coverBg: text("cover_bg").notNull().default(""),
  createdAt: ts("created_at"),
});

export const highlightStories = pgTable(
  "highlight_stories",
  {
    highlightId: integer("highlight_id").notNull().references(() => highlights.id, { onDelete: "cascade" }),
    // Keep the original ID for stable ordering/provenance, but do not FK it to stories:
    // highlights own a media snapshot and must survive deletion/expiry of the source story.
    storyId: integer("story_id").notNull(),
    storyUrl: text("story_url").notNull().default(""),
    storyType: text("story_type").notNull().default("image"),
    storyText: text("story_text").notNull().default(""),
    storyBg: text("story_bg").notNull().default(""),
    storyCreatedAt: timestamp("story_created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.highlightId, t.storyId] })],
);

export const highlightStoryViews = pgTable(
  "highlight_story_views",
  {
    highlightId: integer("highlight_id").notNull().references(() => highlights.id, { onDelete: "cascade" }),
    storyId: integer("story_id").notNull(),
    userId: uid("user_id"),
    liked: boolean("liked").notNull().default(false),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.highlightId, t.storyId, t.userId] })],
);

export const conversations = pgTable(
  "conversations",
  {
    id: serial("id").primaryKey(),
    userA: uid("user_a"),
    userB: uid("user_b"),
    createdAt: ts("created_at"),
  },
  (t) => [uniqueIndex("conv_pair_idx").on(t.userA, t.userB)],
);

export const conversationInbox = pgTable(
  "conversation_inbox",
  {
    conversationId: integer("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
    userId: uid("user_id"),
    folder: text("folder").notNull().default("all"),
    requestStatus: text("request_status").notNull().default("accepted"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index("conversation_inbox_user_status_idx").on(t.userId, t.requestStatus, t.folder)],
);

export const messages = pgTable(
  "messages",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uid("sender_id"),
    kind: text("kind").notNull().default("text"),
    body: text("body").notNull().default(""),
    mediaUrl: text("media_url"),
    postId: integer("post_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: ts("created_at"),
  },
  (t) => [index("messages_conv_idx").on(t.conversationId, t.id)],
);

export const messageReactions = pgTable(
  "message_reactions",
  {
    messageId: integer("message_id").notNull().references(() => messages.id, { onDelete: "cascade" }),
    userId: uid("user_id"),
    emoji: text("emoji").notNull(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId] })],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: uid("user_id"),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: ts("created_at"),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId, t.createdAt)],
);

export const groupConversations = pgTable(
  "group_conversations",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull().default(""),
    avatarUrl: text("avatar_url"),
    createdBy: uid("created_by"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [index("group_conversations_created_idx").on(t.createdBy, t.updatedAt)],
);

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: integer("group_id").notNull().references(() => groupConversations.id, { onDelete: "cascade" }),
    userId: uid("user_id"),
    role: text("role").notNull().default("member"),
    joinedAt: ts("joined_at"),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index("group_members_user_idx").on(t.userId, t.groupId)],
);

export const groupMessages = pgTable(
  "group_messages",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id").notNull().references(() => groupConversations.id, { onDelete: "cascade" }),
    senderId: uid("sender_id"),
    kind: text("kind").notNull().default("text"),
    body: text("body").notNull().default(""),
    mediaUrl: text("media_url"),
    postId: integer("post_id"),
    createdAt: ts("created_at"),
  },
  (t) => [index("group_messages_group_idx").on(t.groupId, t.id)],
);

export const groupMessageReactions = pgTable(
  "group_message_reactions",
  {
    messageId: integer("message_id").notNull().references(() => groupMessages.id, { onDelete: "cascade" }),
    userId: uid("user_id"),
    emoji: text("emoji").notNull(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId] })],
);

export const groupMessageReads = pgTable(
  "group_message_reads",
  {
    messageId: integer("message_id").notNull().references(() => groupMessages.id, { onDelete: "cascade" }),
    userId: uid("user_id"),
    readAt: ts("read_at"),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId] }), index("group_message_reads_user_idx").on(t.userId, t.messageId)],
);

export const notes = pgTable(
  "notes",
  {
    id: serial("id").primaryKey(),
    userId: uid("user_id"),
    text: text("text").notNull(),
    createdAt: ts("created_at"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex("notes_user_idx").on(t.userId), index("notes_expiry_idx").on(t.expiresAt)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: uid("user_id"),
    actorId: uid("actor_id"),
    type: text("type").notNull(),
    postId: integer("post_id"),
    commentId: integer("comment_id"),
    text: text("text").notNull().default(""),
    read: boolean("read").notNull().default(false),
    createdAt: ts("created_at"),
  },
  (t) => [index("notif_user_idx").on(t.userId, t.id)],
);


export const postPollVotes = pgTable(
  "post_poll_votes",
  {
    postId: integer("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
    userId: uid("user_id"),
    optionIndex: integer("option_index").notNull(),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] }), index("post_poll_votes_post_option_idx").on(t.postId, t.optionIndex)],
);

export const liveRooms = pgTable(
  "live_rooms",
  {
    id: serial("id").primaryKey(),
    hostId: uid("host_id"),
    title: text("title").notNull().default(""),
    status: text("status").notNull().default("live"),
    createdAt: ts("created_at"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("live_rooms_status_created_idx").on(t.status, t.createdAt)],
);

export const liveSignals = pgTable(
  "live_signals",
  {
    id: serial("id").primaryKey(),
    roomId: integer("room_id").notNull().references(() => liveRooms.id, { onDelete: "cascade" }),
    senderId: uid("sender_id"),
    recipientId: uid("recipient_id"),
    kind: text("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    createdAt: ts("created_at"),
  },
  (t) => [index("live_signals_room_recipient_idx").on(t.roomId, t.recipientId, t.id)],
);

/* Voice/video calls: raw-SQL routes in h_social.ts depend on these tables. */
export const callSessions = pgTable(
  "call_sessions",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    callerId: uid("caller_id"),
    calleeId: uid("callee_id"),
    mode: text("mode").notNull().default("audio"),
    status: text("status").notNull().default("ringing"),
    createdAt: ts("created_at"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("call_sessions_conv_idx").on(t.conversationId, t.id)],
);

export const callSignals = pgTable(
  "call_signals",
  {
    id: serial("id").primaryKey(),
    callId: integer("call_id")
      .notNull()
      .references(() => callSessions.id, { onDelete: "cascade" }),
    senderId: uid("sender_id"),
    kind: text("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: ts("created_at"),
  },
  (t) => [index("call_signals_call_idx").on(t.callId, t.id)],
);
