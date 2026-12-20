"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, compact, timeAgo } from "@/lib/client";
import type { CommentDTO, PostDTO } from "@/lib/types";
import { useApp } from "./app";
import { LikesLine, PostMedia, usePostActions } from "./PostCard";
import { Avatar, FollowBtn, Icon, Modal, Rich, Spinner, VB } from "./ui";

function CommentRow({ c, reply, canDelete, canEdit, onReply, onLike, onDelete, onSaveEdit }: {
  c: CommentDTO;
  reply?: boolean;
  canDelete: boolean;
  canEdit: boolean;
  onReply: () => void;
  onLike: () => void;
  onDelete: () => void;
  onSaveEdit: (id: number, body: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.body);
  const cancel = () => { setDraft(c.body); setEditing(false); };
  return (
    <div className={"cm" + (reply ? " rep" : "")}>
      <Link href={`/${c.username}`}>
        <Avatar u={c} size={reply ? 26 : 32} />
      </Link>
      <div className="b">
        {editing ? (
          <div className="cm-edit">
            <input className="inp" value={draft} maxLength={1000} autoFocus aria-label="Edit comment"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") cancel(); }} />
            <div className="cm-edit-actions">
              <button type="button" onClick={cancel}>Cancel</button>
              <button type="button" className="link" disabled={!draft.trim()}
                onClick={async () => { await onSaveEdit(c.id, draft.trim()); setEditing(false); }}>Save</button>
            </div>
          </div>
        ) : (
          <>
            <div>
              <Link href={`/${c.username}`}>
                <b>{c.username}</b>
              </Link>
              <VB show={c.verified} /> <Rich text={c.body} />
            </div>
            {c.mediaUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="cm-media" src={c.mediaUrl} alt="Comment photo" loading="lazy" decoding="async" />
            )}
          </>
        )}
        <small>
          <span>{timeAgo(c.createdAt)}</span>
          {c.editedAt && <span>Edited</span>}
          {c.isAuthor && <span className="cm-author-badge">Author</span>}
          {c.likeCount > 0 && <span>{c.likeCount} likes</span>}
          <button onClick={onReply}>Reply</button>
          {canEdit && !editing && <button onClick={() => { setDraft(c.body); setEditing(true); }}>Edit</button>}
          {canDelete && <button onClick={onDelete}>Delete</button>}
        </small>
      </div>
      <button className={"lk" + (c.liked ? " on" : "")} onClick={onLike} aria-label="Like comment">
        <Icon n="heart" />
        {c.likeCount > 0 ? c.likeCount : ""}
      </button>
    </div>
  );
}

function Detail({ post, onClose, onOpenComments, onView, mode = "comments" }: {
  post: PostDTO;
  onClose?: () => void;
  onOpenComments?: () => void;
  onView?: (sessionId: string) => void;
  mode?: "comments" | "post" | "clip-comments";
}) {
  const { p, like, save, repost, mine, openMenu, modals, app } = usePostActions(post, onClose);
  const [comments, setComments] = useState<CommentDTO[] | null>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<CommentDTO | null>(null);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [sortMode, setSortMode] = useState<"for-you" | "newest">("for-you");
  const [sortOpen, setSortOpen] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const sheetTouchY = useRef<number | null>(null);
  const commentLikeBusy = useRef(new Set<number>());
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [cq, setCq] = useState("");
  const [pendingMedia, setPendingMedia] = useState<string | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    api<{ items: CommentDTO[] }>(`/posts/${post.id}/comments`)
      .then((d) => { if (live) setComments(d.items); })
      .catch(() => { if (live) setComments([]); });
    return () => { live = false; };
  }, [post.id]);

  useEffect(() => {
    if (mode !== "comments") return;
    const target = document.querySelector<HTMLElement>('.post[data-post-id="' + post.id + '"]');
    if (!target) return;
    target.classList.add("comment-target");
    const video = target.querySelector("video");
    if (video && !document.hidden) video.play().catch(() => {});
    return () => target.classList.remove("comment-target");
  }, [post.id, mode]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!text.trim() && !pendingMedia) || busy || mediaBusy) return;
    setBusy(true);
    try {
      const d = await api<{ comment: CommentDTO }>(`/posts/${p.id}/comments`, {
        body: { body: text.trim(), parentId: replyTo?.id, mediaUrl: pendingMedia ?? undefined },
      });
      setComments((c) => [...(c ?? []), d.comment]);
      if (d.comment.parentId) setOpen((o) => new Set(o).add(d.comment.parentId!));
      setText("");
      setReplyTo(null);
      setPendingMedia(null);
      setEmojiOpen(false);
      setTimeout(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }), 50);
    } catch (x) {
      app.toast((x as Error).message);
    }
    setBusy(false);
  };

  const attachPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) {
      app.toast("Image must be 8 MB or smaller");
      return;
    }
    setMediaBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Upload failed");
      setPendingMedia(d.url as string);
    } catch (x) {
      app.toast((x as Error).message);
    }
    setMediaBusy(false);
  };

  const saveEdit = async (id: number, body: string) => {
    try {
      const d = await api<{ comment: CommentDTO }>(`/comments/${id}`, { method: "PATCH", body: { body } });
      setComments((l) => (l ?? []).map((x) => (x.id === id ? { ...x, body: d.comment.body, editedAt: d.comment.editedAt } : x)));
      app.toast("Comment updated");
    } catch (x) {
      app.toast((x as Error).message);
    }
  };

  const likeC = async (c: CommentDTO) => {
    if (commentLikeBusy.current.has(c.id)) return;
    commentLikeBusy.current.add(c.id);
    const on = !c.liked;
    setComments((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, liked: on, likeCount: Math.max(0, x.likeCount + (on ? 1 : -1)) } : x)));
    try {
      await api(`/comments/${c.id}/like`, { body: { on } });
    } catch (error) {
      setComments((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, liked: c.liked, likeCount: c.likeCount } : x)));
      app.toast((error as Error).message);
    } finally {
      commentLikeBusy.current.delete(c.id);
    }
  };
  const delC = async (c: CommentDTO) => {
    const previous = comments ?? [];
    setComments(previous.filter((x) => x.id !== c.id && x.parentId !== c.id));
    try {
      await api(`/comments/${c.id}`, { method: "DELETE" });
    } catch (error) {
      setComments(previous);
      app.toast((error as Error).message);
    }
  };
  const reply = (c: CommentDTO) => {
    setReplyTo(c);
    setText(`@${c.username} `);
    input.current?.focus();
  };

  const tops = (comments ?? []).filter((c) => !c.parentId).slice().sort((a, b) => {
    if (sortMode === "newest") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return b.likeCount - a.likeCount || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const kids = (id: number) => (comments ?? []).filter((c) => c.parentId === id);
  const canDel = (c: CommentDTO) => c.userId === app.me.id || mine;
  const canEdit = (c: CommentDTO) => c.userId === app.me.id;
  const needle = cq.trim().toLowerCase();
  // Instagram's comment search: match usernames and comment text, replies included.
  const searchMatches = needle
    ? (comments ?? []).filter((c) => c.username.toLowerCase().includes(needle) || c.body.toLowerCase().includes(needle))
    : null;

  return (
    <div className={"pd pd-" + mode + (sheetExpanded ? " clip-sheet-expanded" : "")}>
      {mode === "clip-comments" && p.kind === "reel" && (
        <div className="pd-clip-preview" aria-label="Reel continues playing while comments are open">
          <PostMedia post={p} onLike={() => like(true)} fill />
        </div>
      )}
      {mode === "post" && (
        <div className="pd-topbar">
          <button type="button" className="pd-back" aria-label="Back to profile" onClick={onClose}><Icon n="back" /></button>
          <strong>{p.kind === "reel" ? "Reels" : "Posts"}</strong><span />
        </div>
      )}
      {mode === "post" && p.kind === "reel" && (
        <div className="pd-reel-stage">
          <PostMedia post={p} onLike={() => like(true)} onView={onView} fill />
          <div className="pd-reel-rail">
            <button type="button" className={"pd-reel-action" + (p.liked ? " liked" : "")} aria-label="Like reel" onClick={() => like(!p.liked)}>
              <Icon n="heart" fill /><span>{compact(p.likeCount)}</span>
            </button>
            <button type="button" className="pd-reel-action" aria-label="Comments" onClick={onOpenComments}>
              <Icon n="comment" /><span>{compact(p.commentCount)}</span>
            </button>
            <button type="button" className={"pd-reel-action" + (p.reposted ? " reposted" : "")} aria-label="Repost" onClick={() => void repost()}>
              <Icon n="repost" />{p.repostCount > 0 && <span>{compact(p.repostCount)}</span>}
            </button>
            <button type="button" className="pd-reel-action" aria-label="Share reel" onClick={() => app.share(p.id)}>
              <Icon n="send" />{p.shareCount > 0 && <span>{compact(p.shareCount)}</span>}
            </button>
            <button type="button" className={"pd-reel-action" + (p.saved ? " saved" : "")} aria-label="Save reel" onClick={save}>
              <Icon n="bookmark" />{p.saveCount > 0 && <span>{compact(p.saveCount)}</span>}
            </button>
            <button type="button" className="pd-reel-action" aria-label="More options" onClick={openMenu}><Icon n="more" /></button>
          </div>
          <div className="pd-reel-info">
            {(p.metadata?.audioLabel || p.metadata?.audioUrl) && (
              <div className="clip-audio" aria-label="Audio">
                <Icon n="volume" size={12} />
                <span>{p.metadata?.audioLabel || `Original audio · ${p.username}`}</span>
              </div>
            )}
            <div className="pd-reel-author">
              <Link href={"/" + p.username} onClick={onClose}><Avatar u={p} size={32} /></Link>
              <Link href={"/" + p.username} onClick={onClose}><b>@{p.username}<VB show={p.verified} /></b></Link>
              {!mine && p.rel === "none" && <FollowBtn username={p.username} rel={p.rel} />}
            </div>
            {p.caption && <p><Rich text={p.caption} /></p>}
            {p.location && <small><Icon n="pin" size={12} /> {p.location}</small>}
          </div>
        </div>
      )}
      {mode === "post" && p.kind !== "reel" && (
        <>
          <div className="pd-insights-row">
            <span>{compact(p.likeCount)} likes · {compact(p.commentCount)} comments</span>
            <span className="pd-date">{timeAgo(p.createdAt)}</span>
          </div>
          <div className="pd-author-head">
            <Link href={"/" + p.username} onClick={onClose}><Avatar u={p} size={38} /></Link>
            <div className="pd-author-copy">
              <Link href={"/" + p.username} onClick={onClose}><b>{p.username}<VB show={p.verified} /></b></Link>
              <small>{p.location ?? timeAgo(p.createdAt)}</small>
            </div>
            {!mine && p.rel === "none" && <FollowBtn username={p.username} rel={p.rel} />}
            <button type="button" className="act" aria-label="Options" onClick={openMenu}><Icon n="more" /></button>
          </div>
          <PostMedia post={p} onLike={() => like(true)} fill />
        </>
      )}
      <div className="pd-r">
        {mode !== "post" && (
          <div
            className="ph comment-sheet-head"
            onTouchStart={(event) => { if (mode === "clip-comments") sheetTouchY.current = event.touches[0]?.clientY ?? null; }}
            onTouchEnd={(event) => {
              if (mode !== "clip-comments" || sheetTouchY.current === null) return;
              const endY = event.changedTouches[0]?.clientY ?? sheetTouchY.current;
              const delta = endY - sheetTouchY.current;
              if (delta < -35) setSheetExpanded(true);
              if (delta > 35) setSheetExpanded(false);
              sheetTouchY.current = null;
            }}
          >
            <strong>Comments</strong>
            <button type="button" className={"cm-sort-trigger" + (sortOpen ? " open" : "")} onClick={() => setSortOpen((v) => !v)} aria-expanded={sortOpen}>
              {sortMode === "for-you" ? "For you" : "Newest"} <span aria-hidden="true">⌄</span>
            </button>
            <button type="button" className="act cm-more" aria-label="Options" onClick={openMenu}><Icon n="more" /></button>
            {onClose && <button type="button" className="xbtn" aria-label="Close comments" onClick={onClose}><Icon n="close" /></button>}
          </div>
        )}
        {sortOpen && mode !== "post" && (
          <div className="cm-sort-menu">
            <button type="button" className={sortMode === "for-you" ? "on" : ""} onClick={() => { setSortMode("for-you"); setSortOpen(false); }}>For you</button>
            <button type="button" className={sortMode === "newest" ? "on" : ""} onClick={() => { setSortMode("newest"); setSortOpen(false); }}>Newest</button>
          </div>
        )}
        {mode !== "post" && !p.commentsOff && (
          <div className="cm-search">
            <Icon n="search" size={15} />
            <input value={cq} onChange={(e) => setCq(e.target.value)} placeholder="Search comments…" aria-label="Search comments" maxLength={60} />
            {cq && (
              <button type="button" className="xbtn" aria-label="Clear search" onClick={() => setCq("")}>
                <Icon n="close" size={13} />
              </button>
            )}
          </div>
        )}
        <div className="pd-c" ref={list}>
          {!cq.trim() && p.caption && (
            <div className="cm cm-cap">
              <Link href={`/${p.username}`} onClick={onClose}>
                <Avatar u={p} size={32} />
              </Link>
              <div className="b">
                <div>
                  <b>{p.username}</b> <Rich text={p.caption} />
                </div>
                <small>{timeAgo(p.createdAt)}</small>
              </div>
            </div>
          )}
          {comments === null ? (
            <div className="cm-skel" aria-label="Loading comments">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="cm-skel-row" style={{ ["--i" as string]: i }}>
                  <span className="skel" />
                  <div><i className="skel" /><i className="skel" /></div>
                </div>
              ))}
            </div>
          ) : p.commentsOff ? (
            <p className="sub" style={{ textAlign: "center", padding: 20 }}>Comments are turned off for this post</p>
          ) : searchMatches ? (
            searchMatches.length === 0 ? (
              <p className="sub" style={{ textAlign: "center", padding: "30px 0" }}>No comments found for “{cq.trim()}”</p>
            ) : (
              searchMatches.map((c) => (
                <CommentRow key={c.id} c={c} reply={!!c.parentId} canDelete={canDel(c)} canEdit={canEdit(c)}
                  onReply={() => reply(c)} onLike={() => likeC(c)} onDelete={() => delC(c)} onSaveEdit={saveEdit} />
              ))
            )
          ) : tops.length === 0 ? (
            <p className="sub" style={{ textAlign: "center", padding: "30px 0" }}>No comments yet — start the conversation</p>
          ) : mode === "post" ? (
            <>
              {tops.slice(0, 2).map((c) => <CommentRow key={c.id} c={c} canDelete={canDel(c)} canEdit={canEdit(c)} onReply={() => reply(c)} onLike={() => likeC(c)} onDelete={() => delC(c)} onSaveEdit={saveEdit} />)}
              {p.commentCount > 0 && <button type="button" className="pd-view-comments" onClick={onOpenComments}>View all {compact(p.commentCount)} comments</button>}
            </>
          ) : (
            tops.map((c) => {
              const ks = kids(c.id);
              const isOpen = open.has(c.id);
              return (
                <div key={c.id}>
                  <CommentRow c={c} canDelete={canDel(c)} canEdit={canEdit(c)} onReply={() => reply(c)} onLike={() => likeC(c)} onDelete={() => delC(c)} onSaveEdit={saveEdit} />
                  {ks.length > 0 && !isOpen && (
                    <button type="button" className="sub rep cm-view-replies" onClick={() => setOpen(new Set(open).add(c.id))}>
                      View {ks.length} {ks.length === 1 ? "reply" : "replies"}
                    </button>
                  )}
                  {isOpen && ks.map((k) => <CommentRow key={k.id} c={k} reply canDelete={canDel(k)} canEdit={canEdit(k)} onReply={() => reply(c)} onLike={() => likeC(k)} onDelete={() => delC(k)} onSaveEdit={saveEdit} />)}
                </div>
              );
            })
          )}
        </div>
        <div className="pd-f">
          <div className="pa" style={{ paddingTop: 0 }}>
            <button className={"act" + (p.liked ? " liked" : "")} aria-label="Like" onClick={() => like(!p.liked)}>
              <Icon n="heart" />
            </button>
            <button className="act" aria-label="Comment" onClick={() => mode === "post" ? onOpenComments?.() : input.current?.focus()}>
              <Icon n="comment" />
            </button>
            <button className="act" aria-label="Share" onClick={() => app.share(p.id)}>
              <Icon n="send" />
            </button>
            <span style={{ flex: 1 }} />
            <button className={"act" + (p.saved ? " saved" : "")} aria-label="Save" onClick={save}>
              <Icon n="bookmark" />
            </button>
          </div>
          <div className="pd-likes-meta" style={{ padding: "0 12px 8px", fontSize: 13.5 }}>
            <LikesLine p={p} mine={mine} />
            <div className="sub" style={{ fontSize: 11.5, marginTop: 2 }}>{timeAgo(p.createdAt)} ago</div>
          </div>
          {mode !== "post" && !p.commentsOff && p.commentsLimited && (
            <p className="cm-limited" role="status">Comments on this post have been limited.</p>
          )}
          {mode !== "post" && !p.commentsOff && (
            <div className="cm-quick" role="group" aria-label="Quick reactions">
              {["❤️", "🙌", "🔥", "🥰", "😮", "😢", "👏", "🤩", "😂"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="cm-quick-btn"
                  aria-label={`React ${emoji}`}
                  onClick={() => {
                    setReplyTo(null);
                    setText((current) => (current.trim() ? `${current} ${emoji}` : emoji));
                    input.current?.focus();
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
          {mode !== "post" && !p.commentsOff && emojiOpen && (
            <div className="cm-emoji-pop" role="menu" aria-label="Emoji picker">
              {["😀", "😂", "🥹", "😍", "🥰", "😎", "🤩", "😭", "🥺", "😅", "😮", "🤯", "❤️", "🔥", "✨", "💯", "👏", "🙌", "🤝", "🙏", "💪", "🎉", "🌈", "☕"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  role="menuitem"
                  aria-label={`Insert ${emoji}`}
                  onClick={() => {
                    setText((current) => current + emoji);
                    setEmojiOpen(false);
                    input.current?.focus();
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
          {mode !== "post" && !p.commentsOff && (
            <>
              {(pendingMedia || mediaBusy) && (
                <div className="cm-media-chip" aria-label="Photo attached to comment">
                  {mediaBusy ? (
                    <span className="spin" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pendingMedia!} alt="" />
                  )}
                  {!mediaBusy && (
                    <button type="button" aria-label="Remove photo" onClick={() => setPendingMedia(null)}>
                      <Icon n="close" size={12} />
                    </button>
                  )}
                </div>
              )}
              <form className="cmtbox cm-composer" onSubmit={send}>
                <Avatar u={app.me} size={30} />
                <input ref={input} className="inp" placeholder={replyTo ? `Reply to @${replyTo.username}…` : "Add a comment…"} value={text} onChange={(e) => setText(e.target.value)} onFocus={() => { if (mode === "clip-comments") setSheetExpanded(true); }} maxLength={1000} />
                {replyTo && (
                  <button type="button" className="xbtn" aria-label="Reply cancel" onClick={() => { setReplyTo(null); setText(""); }}>
                    <Icon n="close" />
                  </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={attachPhoto} tabIndex={-1} aria-hidden="true" />
                <button type="button" className="cm-tool" aria-label="Add photo" disabled={mediaBusy} onClick={() => fileRef.current?.click()}>
                  <Icon n="image" size={18} />
                </button>
                <button type="button" className={"cm-tool" + (emojiOpen ? " on" : "")} aria-label="Emoji picker" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((v) => !v)}>
                  <Icon n="smile" size={18} />
                </button>
                <button className="link" disabled={!text.trim() && !pendingMedia || busy || mediaBusy}>Post</button>
              </form>
            </>
          )}
        </div>
      </div>
      {modals}
    </div>
  );
}

export function PostDetail({ id, onClose, onOpenComments, mode = "comments" }: {
  id: number;
  onClose?: () => void;
  onOpenComments?: () => void;
  mode?: "comments" | "post" | "clip-comments";
}) {
  const [post, setPost] = useState<PostDTO | null>(null);
  const [err, setErr] = useState("");
  const recordReelView = useCallback((sessionId: string) => {
    api<{ viewCount: number }>("/posts/" + id + "/view", { method: "POST", body: { sessionId } })
      .then((result) => {
        setPost((current) => current ? { ...current, viewCount: result.viewCount } : current);
        window.dispatchEvent(new Event("gs:views"));
      })
      .catch(() => {});
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPost(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setErr("");
    api<{ post: PostDTO }>(`/posts/${id}`)
      .then((d) => setPost(d.post))
      .catch((e) => setErr(e.message));
  }, [id]);

  if (err)
    return (
      <div className="empty">
        <span className="em"><Icon n="lock" /></span>
        <b>Post not found</b>
        <p>{err}</p>
      </div>
    );
  if (!post) return <div style={{ minHeight: 300, display: "grid", placeItems: "center" }}><Spinner /></div>;
  return <Detail post={post} onClose={onClose} onOpenComments={onOpenComments} onView={recordReelView} mode={mode} />;
}

export default function PostModal({ id, mode = "comments", onClose, onOpenComments }: {
  id: number;
  mode?: "comments" | "post" | "clip-comments";
  onClose: () => void;
  onOpenComments?: () => void;
}) {
  const className = mode === "post" ? "post-mode" : mode === "clip-comments" ? "clip-comments-mode" : "comments-mode";
  return (
    <Modal onClose={onClose} width={1040} className={className}>
      <PostDetail id={id} onClose={onClose} onOpenComments={onOpenComments} mode={mode} />
    </Modal>
  );
}
