"use client";
import Link from "next/link";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { api, compact, FILTERS, timeAgo } from "@/lib/client";
import type { PostDTO } from "@/lib/types";
import { useApp } from "./app";
import { AutoVideo, Avatar, ConfirmDialog, dispatchFollow, Icon, Menu, Modal, Rich, VB } from "./ui";

/* ---------- carousel (native scroll-snap = buttery on touch) ---------- */
export function PostMedia({ post, onLike, fill, onView }: { post: PostDTO; onLike: () => void; fill?: boolean; onView?: (sessionId: string) => void }) {
  const car = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [burst, setBurst] = useState(0);
  const last = useRef(0);
  const scrollRaf = useRef(0);
  const { muted, toggleMute } = useApp();
  const n = post.media.length;
  const css = FILTERS[post.filter]?.css;
  const st = css && css !== "none" ? { filter: css } : undefined;

  useEffect(() => () => cancelAnimationFrame(scrollRaf.current), []);
  const onScroll = () => {
    if (scrollRaf.current) return;
    // Swipe fires scroll events far faster than the UI needs; sample once per frame.
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0;
      const el = car.current;
      if (!el || !el.clientWidth) return;
      const i = Math.round(el.scrollLeft / el.clientWidth);
      setIdx((prev) => (prev === i ? prev : i));
    });
  };
  const go = (d: number) => car.current?.scrollTo({ left: (idx + d) * car.current.clientWidth, behavior: "smooth" });
  const tap = () => {
    const now = Date.now();
    if (now - last.current < 320) {
      onLike();
      setBurst((b) => b + 1);
      last.current = 0;
    } else last.current = now;
  };

  return (
    <div className={"pm" + (!fill && post.kind === "reel" ? " natural" : "") + (post.kind === "reel" ? " reel" : " square")} style={fill ? { aspectRatio: "auto", height: "100%" } : undefined} onClick={tap}>
      <div className="car" ref={car} onScroll={onScroll}>
        {post.media.map((m, i) =>
          m.type === "video" ? (
            <AutoVideo key={i} src={m.url} filter={post.filter} onView={onView} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={m.url} alt={`Post by ${post.username}`} loading="lazy" decoding="async" draggable={false} style={st} />
          ),
        )}
      </div>
      {post.metadata?.overlayText && <div className="pm-overlay-text">{post.metadata.overlayText}</div>}
      {post.metadata?.audioUrl && <audio className="post-audio-player" controls preload="none" src={post.metadata.audioUrl} />}
      {n > 1 && <span className="cnt">{idx + 1}/{n}</span>}
      {n > 1 && (
        <div className="dots">
          {post.media.map((_, i) => (
            <button
              key={i}
              type="button"
              className={i === idx ? "on" : ""}
              aria-label={`Go to slide ${i + 1}`}
              onClick={(e) => { e.stopPropagation(); car.current?.scrollTo({ left: i * car.current.clientWidth, behavior: "smooth" }); }}
            />
          ))}
        </div>
      )}
      {n > 1 && idx > 0 && <button className="nb l" aria-label="Previous" onClick={(e) => { e.stopPropagation(); go(-1); }}>‹</button>}
      {n > 1 && idx < n - 1 && <button className="nb r" aria-label="Next" onClick={(e) => { e.stopPropagation(); go(1); }}>›</button>}
      {burst > 0 && (
        <div className="burst" key={burst}>
          <Icon n="heart" fill />
        </div>
      )}
      {post.media.some((m) => m.type === "video") && (
        <button className="mute" aria-label={muted ? "Sound on" : "Mute"} onClick={(e) => { e.stopPropagation(); toggleMute(); }}>
          <Icon n={muted ? "mute" : "volume"} />
        </button>
      )}
    </div>
  );
}

function EditCaption({ p, onSaved, onClose }: { p: PostDTO; onSaved: (c: string) => void; onClose: () => void }) {
  const [v, setV] = useState(p.caption);
  const { toast } = useApp();
  return (
    <Modal onClose={onClose} title="Edit caption" width={460}>
      <div className="mb">
        <textarea className="inp" rows={5} value={v} maxLength={2200} onChange={(e) => setV(e.target.value)} autoFocus />
        <button
          className="btn lime"
          style={{ width: "100%", marginTop: 12, padding: 11 }}
          onClick={async () => {
            try {
              await api(`/posts/${p.id}`, { method: "PATCH", body: { caption: v } });
              onSaved(v);
              toast("Caption updated");
              onClose();
            } catch (e) {
              toast((e as Error).message);
            }
          }}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}

/* one hook = every post action (used by feed card, detail view) */
export function usePostActions(initial: PostDTO, onDeleted?: () => void) {
  const app = useApp();
  const [p, setP] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"delete" | "block" | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const likeBusy = useRef(false);
  useEffect(() => {
    // Keep the local copy in sync when the feed refreshes the post prop.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setP(initial);
  }, [initial]);
  const mine = p.userId === app.me.id;

  const like = async (on: boolean) => {
    if (likeBusy.current || p.liked === on) return;
    likeBusy.current = true;
    setP((x) => ({ ...x, liked: on, likeCount: Math.max(0, x.likeCount + (on ? 1 : -1)) }));
    try {
      const d = await api<{ liked: boolean; likeCount: number }>(`/posts/${p.id}/like`, { body: { on } });
      setP((x) => ({ ...x, liked: d.liked, likeCount: d.likeCount }));
    } catch (e) {
      setP((x) => ({ ...x, liked: !on, likeCount: Math.max(0, x.likeCount + (on ? -1 : 1)) }));
      app.toast((e as Error).message);
    } finally {
      likeBusy.current = false;
    }
  };
  const save = async () => {
    const on = !p.saved;
    setP((x) => ({ ...x, saved: on, saveCount: Math.max(0, x.saveCount + (on ? 1 : -1)) }));
    app.patchSummary((s) => ({ saved: Math.max(0, (s?.saved ?? 0) + (on ? 1 : -1)) }));
    app.toast(on ? "Added to saved posts" : "Removed from saved posts");
    try {
      await api(`/posts/${p.id}/save`, { body: { on } });
      window.dispatchEvent(new Event("gs:summary"));
    } catch (e) {
      setP((x) => ({ ...x, saved: !on, saveCount: Math.max(0, x.saveCount + (on ? -1 : 1)) }));
      app.patchSummary((s) => ({ saved: Math.max(0, (s?.saved ?? 0) + (on ? -1 : 1)) }));
      app.toast((e as Error).message);
    }
  };
  const patch = async (b: Partial<PostDTO>, msg: string) => {
    try {
      await api(`/posts/${p.id}`, { method: "PATCH", body: b });
      setP((x) => ({ ...x, ...b }));
      app.toast(msg);
    } catch (e) {
      app.toast((e as Error).message);
    }
  };
  const repost = async () => {
    const on = !p.reposted;
    setP((x) => ({ ...x, reposted: on, repostCount: Math.max(0, x.repostCount + (on ? 1 : -1)) }));
    if (on) app.toast("Reposted — your followers will see it");
    try {
      const d = await api<{ reposted: boolean; repostCount: number }>(`/posts/${p.id}/repost`, { body: { on } });
      setP((x) => ({ ...x, reposted: d.reposted, repostCount: d.repostCount }));
      if (d.reposted) window.dispatchEvent(new Event("gs:reposted"));
    } catch (e) {
      setP((x) => ({ ...x, reposted: !on, repostCount: Math.max(0, x.repostCount + (on ? -1 : 1)) }));
      app.toast((e as Error).message);
    }
  };
  const pin = async () => {
    try {
      const d = await api<{ isPinned: boolean }>(`/posts/${p.id}/pin`, { body: { on: !p.isPinned } });
      setP((x) => ({ ...x, isPinned: d.isPinned }));
      app.toast(d.isPinned ? "Pinned to your profile" : "Unpinned from your profile");
      window.dispatchEvent(new Event("gs:posted"));
    } catch (e) {
      app.toast((e as Error).message);
    }
  };
  // Share sheet reports the fresh count after a send/copy.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ postId: number; shareCount: number }>).detail;
      if (d && d.postId === p.id) setP((x) => ({ ...x, shareCount: d.shareCount }));
    };
    window.addEventListener("gs:shared", h);
    return () => window.removeEventListener("gs:shared", h);
  }, [p.id]);
  const runConfirmation = async () => {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    try {
      if (confirmAction === "delete") {
        await api(`/posts/${p.id}`, { method: "DELETE" });
        app.toast("Post deleted");
        window.dispatchEvent(new Event("gs:posted"));
        onDeleted?.();
      } else {
        await api(`/users/${p.username}/block`, { body: { on: true } });
        app.toast(`@${p.username} blocked`);
        onDeleted?.();
      }
      setConfirmAction(null);
    } catch (e) {
      app.toast((e as Error).message);
    } finally {
      setConfirmBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/p/${p.id}`);
      app.toast("Link copied");
    } catch {
      app.toast("Couldn't copy the link");
    }
  };

  const items = mine
    ? [
        { label: "Edit caption", run: () => setEdit(true) },
        { label: p.isPinned ? "Unpin from profile" : "Pin to profile", run: () => void pin() },
        { label: p.hideLikes ? "Show like count" : "Hide like count", run: () => patch({ hideLikes: !p.hideLikes }, p.hideLikes ? "Like counts are now visible" : "Like counts are now hidden") },
        { label: p.commentsOff ? "Turn comments on" : "Turn comments off", run: () => p.commentsOff ? patch({ commentsOff: false }, "Comments are now on") : patch({ commentsOff: true, commentsLimited: false }, "Comments are now off") },
        { label: p.commentsLimited ? "Open comments to everyone" : "Limit comments", run: () => p.commentsLimited ? patch({ commentsLimited: false }, "Comments are open to everyone again") : patch({ commentsLimited: true, commentsOff: false }, "Comments are limited to your circle") },
        { label: "Copy link", run: copy },
        { label: "Delete", red: true, run: () => setConfirmAction("delete") },
      ]
    : [
        {
          label: "Report",
          red: true,
          run: async () => {
            await api(`/users/${p.username}/report`, { body: { reason: "post:" + p.id } }).catch(() => {});
            app.toast("Report submitted. We'll review it");
          },
        },
        {
          label: p.rel === "accepted" ? "Unfollow" : "Follow",
          run: () => {
            const prev = p.rel;
            const on = prev !== "accepted";
            const optimistic: PostDTO["rel"] = on ? "accepted" : "none";
            setP((x) => ({ ...x, rel: optimistic }));
            dispatchFollow(p.username, optimistic, prev);
            api<{ rel: PostDTO["rel"] }>(`/users/${p.username}/follow`, { body: { on } })
              .then((d) => {
                if (d.rel !== optimistic) {
                  setP((x) => ({ ...x, rel: d.rel }));
                  dispatchFollow(p.username, d.rel, optimistic);
                }
              })
              .catch((e) => {
                setP((x) => ({ ...x, rel: prev }));
                dispatchFollow(p.username, prev, optimistic);
                app.toast((e as Error).message);
              });
          },
        },
        { label: "Copy link", run: copy },
        { label: "Block", red: true, run: () => setConfirmAction("block") },
      ];

  const modals = (
    <>
      {menu && <Menu items={items} onClose={() => setMenu(false)} />}
      {edit && <EditCaption p={p} onSaved={(c) => setP((x) => ({ ...x, caption: c }))} onClose={() => setEdit(false)} />}
      {confirmAction && (
        <ConfirmDialog
          title={confirmAction === "delete" ? "Delete this post?" : "Block this account?"}
          message={confirmAction === "delete" ? "This action cannot be undone. The post will be removed." : `Block @${p.username}? They will no longer be able to interact with your account.`}
          confirmLabel={confirmAction === "delete" ? "Delete post" : "Block account"}
          danger
          busy={confirmBusy}
          onClose={() => !confirmBusy && setConfirmAction(null)}
          onConfirm={() => void runConfirmation()}
        />
      )}
    </>
  );
  return { p, setP, mine, like, save, repost, openMenu: () => setMenu(true), modals, app };
}

export function LikesLine({ p, mine }: { p: PostDTO; mine: boolean }) {
  const { openUsers } = useApp();
  if (p.hideLikes && !mine) return <span style={{ fontWeight: 600 }}>Likes are hidden</span>;
  if (p.likeCount === 0) return <span className="sub">Be the first to like this</span>;
  return (
    <button style={{ fontWeight: 700 }} onClick={() => openUsers("People who liked this", `/posts/${p.id}/likes`)}>
      {compact(p.likeCount)} {p.likeCount === 1 ? "like" : "likes"}
    </button>
  );
}

export const PostCard = memo(function PostCard({ post, i = 0, onRemoved }: { post: PostDTO; i?: number; onRemoved?: (id: number) => void }) {
  const { p, like, save, repost, mine, openMenu, modals, app } = usePostActions(post, () => onRemoved?.(post.id));
  const trackReelView = useCallback((sessionId: string) => {
    api<{ viewCount: number }>("/posts/" + p.id + "/view", { method: "POST", body: { sessionId } })
      .then(() => window.dispatchEvent(new Event("gs:views")))
      .catch(() => {});
  }, [p.id]);
  const [more, setMore] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [extra, setExtra] = useState(0);
  const [poll, setPoll] = useState<{ choice: number | null; counts: number[] }>({ choice: post.myPollVote ?? null, counts: post.pollCounts ?? [] });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPoll({ choice: post.myPollVote ?? null, counts: post.pollCounts ?? [] });
  }, [post.id, post.myPollVote, post.pollCounts]);
  const long = p.caption.length > 130 || p.caption.split("\n").length > 2;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await api(`/posts/${p.id}/comments`, { body: { body: text.trim() } });
      setText("");
      setExtra((x) => x + 1);
      app.toast("Comment posted");
    } catch (x) {
      app.toast((x as Error).message);
    }
    setBusy(false);
  };

  return (
    <article className="lite post rise" data-post-id={p.id} style={{ ["--i" as string]: i % 3 }}>
      {p.repostBy && p.repostBy.username.toLowerCase() !== p.username.toLowerCase() && (
        <div className="repost-head">
          <Icon n="repost" size={13} />
          <Link href={`/${p.repostBy.username}`}>
            <b>{p.repostBy.username.toLowerCase() === app.me.username.toLowerCase() ? "You" : p.repostBy.username}</b>
          </Link>
          <span>reposted</span>
        </div>
      )}
      <div className="ph">
        <Link href={`/${p.username}`}>
          <Avatar u={p} size={40} />
        </Link>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Link href={`/${p.username}`}>
            <b>
              {p.username}
              <VB show={p.verified} />
            </b>
          </Link>
          <small>
            {p.location ? p.location + " · " : ""}
            {timeAgo(p.createdAt)}
            
          </small>
        </div>
        {!mine && p.rel === "none" && (
          <button className="link" onClick={async () => { const d = await api<{ rel: PostDTO["rel"] }>(`/users/${p.username}/follow`, { body: { on: true } }).catch(() => null); if (d) app.toast(d.rel === "pending" ? "Follow request sent" : `You are now following @${p.username}`); }}>
            Follow
          </button>
        )}
        <button className="act" aria-label="More options" onClick={openMenu}>
          <Icon n="more" />
        </button>
      </div>

      <PostMedia post={p} onLike={() => like(true)} onView={p.kind === "reel" ? trackReelView : undefined} />

      <div className="pa">
        <button className={"act" + (p.liked ? " liked" : "")} aria-label="Like" aria-pressed={p.liked} onClick={() => like(!p.liked)}>
          <Icon n="heart" />
        </button>
        <button className="act" aria-label="Comments" onClick={() => app.openPost(p.id, "comments")}>
          <Icon n="comment" />
          {p.commentCount > 0 && <span>{compact(p.commentCount)}</span>}
        </button>
        <button className={"act" + (p.reposted ? " reposted" : "")} aria-label="Repost" aria-pressed={p.reposted} onClick={() => void repost()}>
          <Icon n="repost" />
          {p.repostCount > 0 && <span>{compact(p.repostCount)}</span>}
        </button>
        <button className="act" aria-label="Share" onClick={() => app.share(p.id)}>
          <Icon n="send" />
          {p.shareCount > 0 && <span>{compact(p.shareCount)}</span>}
        </button>
        <span style={{ flex: 1 }} />
        <button className={"act" + (p.saved ? " saved" : "")} aria-label="Save" aria-pressed={p.saved} onClick={save}>
          <Icon n="bookmark" />
        </button>
      </div>

      <div className="pb">
        <LikesLine p={p} mine={mine} />
        {p.caption && (
          <p style={long && !more ? { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" } : undefined}>
            <b>{p.username}</b> <Rich text={p.caption} />
          </p>
        )}
        {p.metadata?.prompt && <div className="post-prompt"><small>Prompt</small><b>{p.metadata.prompt}</b></div>}
        {p.metadata?.pollQuestion && (p.metadata.pollOptions?.length ?? 0) >= 2 && (
          <div className="post-poll">
            <b>{p.metadata.pollQuestion}</b>
            {(p.metadata.pollOptions ?? []).map((option, index) => {
              const total = poll.counts.reduce((sum, value) => sum + value, 0);
              const count = poll.counts[index] ?? 0;
              const percent = total ? Math.round(count / total * 100) : 0;
              return (
                <button key={index} type="button" className={"post-poll-option" + (poll.choice === index ? " chosen" : "")} disabled={poll.choice !== null}
                  onClick={async () => {
                    try {
                      const result = await api<{ myVote: number; counts: number[] }>(`/posts/${p.id}/poll-vote`, { body: { optionIndex: index } });
                      setPoll({ choice: result.myVote, counts: result.counts });
                    } catch (error) {
                      app.toast((error as Error).message);
                    }
                  }}>
                  <span>{option}</span>
                  {poll.choice !== null && <><i style={{ width: percent + "%" }} /><b>{percent}%</b></>}
                </button>
              );
            })}
            <small>{poll.choice === null ? "Tap to vote" : poll.counts.reduce((sum, value) => sum + value, 0) + " votes"}</small>
          </div>
        )}
        {p.metadata?.externalLink && <a className="post-external-link" href={p.metadata.externalLink} target="_blank" rel="noreferrer">Open link <Icon n="link" size={12} /></a>}
        {p.metadata?.audioLabel && <div className="post-audio-label"><Icon n="volume" size={12} /> {p.metadata.audioLabel}</div>}
        {long && !more && (
          <button className="mu" onClick={() => setMore(true)}>
            See more…
          </button>
        )}
        {p.commentsOff ? (
          <span className="mu" style={{ cursor: "default", display: "block" }}>Comments are turned off for this post</span>
        ) : (
          p.commentCount + extra > 0 && (
            <button className="mu" style={{ display: "block" }} onClick={() => app.openPost(p.id, "comments")}>
              View all {p.commentCount + extra} comments
            </button>
          )
        )}
      </div>
      {!p.commentsOff && (
        <form className="cmtbox" onSubmit={send}>
          <Avatar u={app.me} size={28} />
          <input className="inp" placeholder="Write a comment…" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Write a comment" />
          {text.trim() && <button className="link" disabled={busy}>Post</button>}
        </form>
      )}
      {modals}
    </article>
  );
});
