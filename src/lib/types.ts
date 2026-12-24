export type Rel = "none" | "accepted" | "pending";
export type Media = { url: string; type: "image" | "video" };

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

export type UserLite = {
  id: number;
  username: string;
  name: string;
  avatarUrl: string | null;
  verified?: boolean;
  isPrivate?: boolean;
  rel?: Rel;
  isMe?: boolean;
  followers?: number;
  mutual?: number;
  hasStory?: boolean;
  isMuted?: boolean;
  isFavorite?: boolean;
  isCloseFriend?: boolean;
  liked?: boolean;
  likedAt?: string;
  viewedAt?: string;
};

export type PostDTO = {
  id: number;
  userId: number;
  username: string;
  name: string;
  avatarUrl: string | null;
  verified: boolean;
  caption: string;
  location: string | null;
  kind: "post" | "reel";
  filter: string;
  commentsOff: boolean;
  commentsLimited: boolean;
  hideLikes: boolean;
  isPinned: boolean;
  shareCount: number;
  metadata?: {
    audience?: "everyone" | "followers";
    externalLink?: string;
    productTag?: { name: string; price?: string; url: string } | null;
    aiLabel?: boolean;
    hideShareCount?: boolean;
    prompt?: string;
    pollQuestion?: string;
    pollOptions?: string[];
    overlayText?: string;
    taggedUsernames?: string[];
    audioLabel?: string;
    audioUrl?: string;
    audioSourcePostId?: number;
    aspect?: "1:1" | "4:5";
  };
  pollCounts?: number[];
  myPollVote?: number | null;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  viewCount: number;
  saveCount: number;
  liked: boolean;
  saved: boolean;
  rel: Rel;
  media: Media[];
};

export type CommentDTO = {
  id: number;
  parentId: number | null;
  body: string;
  mediaUrl?: string | null;
  editedAt?: string | null;
  isAuthor?: boolean;
  createdAt: string;
  userId: number;
  username: string;
  avatarUrl: string | null;
  verified: boolean;
  likeCount: number;
  liked: boolean;
};

export type StoryDTO = {
  id: number;
  url: string;
  type: "image" | "video" | "text";
  text: string;
  bg: string;
  createdAt: string;
  seen: boolean;
  liked: boolean;
  viewCount: number;
};

export type StoryGroup = {
  user: { id: number; username: string; name: string; avatarUrl: string | null };
  isMe: boolean;
  favorite?: boolean;
  closeFriend?: boolean;
  stories: StoryDTO[];
  allSeen: boolean;
};

export type MeDTO = {
  id: number;
  username: string;
  name: string;
  bio: string;
  website: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  isPrivate: boolean;
  verified: boolean;
  hideLikes: boolean;
  settings?: UserSettings;
  postCount: number;
  followers: number;
  following: number;
};

export type Counts = { notifications: number; messages: number };

export type MessageDTO = {
  id: number;
  senderId: number;
  kind: "text" | "image" | "video" | "post" | "story" | "audio";
  body: string;
  mediaUrl: string | null;
  postId: number | null;
  readAt: string | null;
  createdAt: string;
  reactions: { emoji: string; userId: number }[] | null;
  post: { id: number; username: string; url: string | null; type: string | null; kind: "post" | "reel"; caption: string; aspect?: string | null } | null;
  senderName?: string;
  senderUsername?: string;
  senderAvatarUrl?: string | null;
};

export type ChatDTO = {
  id: number;
  userId: number;
  username: string;
  name: string;
  avatarUrl: string | null;
  verified: boolean;
  body: string | null;
  kind: string | null;
  lastSender: number | null;
  lastAt: string;
  unread: number;
  hasStory: boolean;
  rel?: Rel;
  theyFollow?: boolean;
  folder?: "all" | "general";
  requestStatus?: "none" | "pending" | "accepted" | "declined";
  isGroup?: boolean;
  memberCount?: number;
};

export type NotifDTO = {
  id: number;
  type: string;
  text: string;
  read: boolean;
  createdAt: string;
  postId: number | null;
  commentId: number | null;
  actorId: number;
  username: string;
  name: string;
  avatarUrl: string | null;
  verified: boolean;
  thumb: string | null;
  thumbType: string | null;
  rel: Rel;
  pending: boolean;
};
