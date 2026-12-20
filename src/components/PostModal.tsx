"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, compact, timeAgo } from "@/lib/client";
import type { CommentDTO, PostDTO } from "@/lib/types";
import { useApp } from "./app";
import { LikesLine, PostMedia, usePostActions } from "./PostCard";
import { Avatar, FollowBtn, Icon, Modal, Rich, Spinner, VB } from "./ui";

function CommentRow({ c, reply, canDelete, onReply, onLike, onDelete }: { c: CommentDTO; reply?: boolean; canDelete: boolean; onReply: () => void; onLike: () => void; onDelete: () => void }) {
  return (
    <div className={"cm" + (reply ? " rep" : "")}>
      <Link href={`/${c.username}`}>
        <Avatar u={c} size={reply ? 26 : 32} />
      </Link>
      <div className="b">
        <div>
          <Link href={`/${c.username}`}>
            <b>{c.username}</b>
          </Link>
          <VB show={c.verified} /> <Rich text={c.body} />
        </div>
        <small>
          <span>{timeAgo(c.createdAt)}</span>
          {c.likeCount > 0 && <span>{c.likeCount} likes</span>}
          <button onClick={onReply}>Reply</button>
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
  const { p, like, save, mine, openMenu, modals, app } = usePostActions(post, onClose);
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
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const d = await api<{ comment: CommentDTO }>(`/posts/${p.id}/comments`, { body: { body: text.trim(), parentId: replyTo?.id } });
      setComments((c) => [...(c ?? []), d.comment]);
      if (d.comment.parentId) setOpen((o) => new Set(o).add(d.comment.parentId!));
      setText("");
      setReplyTo(null);
      setTimeout(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }), 50);
    } catch (x) {
      app.toast((x as Error).message);
    }
    setBusy(false);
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
            <button type="button" className="pd-reel-action" aria-label="Share reel" onClick={() => app.share(p.id)}><Icon n="send" /></button>
            <button type="button" className={"pd-reel-action" + (p.saved ? " saved" : "")} aria-label="Save reel" onClick={save}><Icon n="bookmark" /></button>
            <button type="button" className="pd-reel-action" aria-label="More options" onClick={openMenu}><Icon n="more" /></button>
          </div>
          <div className="pd-reel-info">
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
        <div className="pd-c" ref={list}>
          {p.caption && (
            <div className="cm">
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
          ) : tops.length === 0 ? (
            <p className="sub" style={{ textAlign: "center", padding: "30px 0" }}>No comments yet — start the conversation</p>
          ) : mode === "post" ? (
            <>
              {tops.slice(0, 2).map((c) => <CommentRow key={c.id} c={c} canDelete={canDel(c)} onReply={() => reply(c)} onLike={() => likeC(c)} onDelete={() => delC(c)} />)}
              {p.commentCount > 0 && <button type="button" className="pd-view-comments" onClick={onOpenComments}>View all {compact(p.commentCount)} comments</button>}
            </>
          ) : (
            tops.map((c) => {
              const ks = kids(c.id);
              const isOpen = open.has(c.id);
              return (
                <div key={c.id}>
                  <CommentRow c={c} canDelete={canDel(c)} onReply={() => reply(c)} onLike={() => likeC(c)} onDelete={() => delC(c)} />
                  {ks.length > 0 && !isOpen && (
                    <button type="button" className="sub rep cm-view-replies" onClick={() => setOpen(new Set(open).add(c.id))}>
                      View {ks.length} {ks.length === 1 ? "reply" : "replies"}
                    </button>
                  )}
                  {isOpen && ks.map((k) => <CommentRow key={k.id} c={k} reply canDelete={canDel(k)} onReply={() => reply(c)} onLike={() => likeC(k)} onDelete={() => delC(k)} />)}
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
          {mode !== "post" && !p.commentsOff && (
            <form className="cmtbox cm-composer" onSubmit={send}>
              <Avatar u={app.me} size={30} />
              <input ref={input} className="inp" placeholder={replyTo ? `Reply to @${replyTo.username}…` : "Add a comment…"} value={text} onChange={(e) => setText(e.target.value)} onFocus={() => { if (mode === "clip-comments") setSheetExpanded(true); }} maxLength={1000} />
              {replyTo && (
                <button type="button" className="xbtn" aria-label="Reply cancel" onClick={() => { setReplyTo(null); setText(""); }}>
                  <Icon n="close" />
                </button>
              )}
              <button className="link" disabled={!text.trim() || busy}>Post</button>
            </form>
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
