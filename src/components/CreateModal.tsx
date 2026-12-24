"use client";
import { useEffect, useRef, useState } from "react";
import { api, compressImage, emit, FILTERS, GRADIENTS, uploadFile } from "@/lib/client";
import type { UserLite } from "@/lib/types";
import type { AudioSelection } from "./app";
import ClipRecorder from "./ClipRecorder";
import { useApp } from "./app";
import LiveStudio from "./LiveStudio";
import { Avatar, Icon, Modal } from "./ui";

type Tab = "post" | "vibe" | "clip" | "live";
type Step = "camera" | "edit" | "details";
type F = { file: File; url: string; type: "image" | "video" };

async function videoIsPortrait(file: File): Promise<boolean> {
  if (!file.type.startsWith("video/")) return false;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<boolean>((resolve) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.onloadedmetadata = () => {
        const portrait = video.videoHeight > 0 && video.videoWidth > 0 && video.videoHeight / video.videoWidth >= 1.4;
        URL.revokeObjectURL(url);
        resolve(portrait);
      };
      video.onerror = () => { URL.revokeObjectURL(url); resolve(false); };
      video.src = url;
    });
  } catch {
    URL.revokeObjectURL(url);
    return false;
  }
}

export default function CreateModal({ tab: initialTab, initialAudio, onClose }: { tab: "post" | "vibe" | "clip"; initialAudio?: AudioSelection; onClose: () => void }) {
  const app = useApp();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [step, setStep] = useState<Step>("camera");
  const [files, setFiles] = useState<F[]>([]);
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState("");
  const [externalLink, setExternalLink] = useState("");
  const [productName, setProductName] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [filter, setFilter] = useState("none");
  const [commentsOff, setCommentsOff] = useState(() => app.me.settings?.allowComments === false);
  const [hideLikes, setHideLikes] = useState(false);
  const [hideShareCount, setHideShareCount] = useState(false);
  const [aiLabel, setAiLabel] = useState(false);
  const [shareToStory, setShareToStory] = useState(false);
  const [audience, setAudience] = useState<"everyone" | "followers">("everyone");
  const [prompt, setPrompt] = useState("");
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [overlayText, setOverlayText] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [cropMode, setCropMode] = useState<"cover" | "contain">("cover");
  const [postSize, setPostSize] = useState<"1:1" | "4:5">("1:1");
  const [textMode, setTextMode] = useState(false);
  const [bg, setBg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [tagQuery, setTagQuery] = useState("");
  const [tagResults, setTagResults] = useState<UserLite[]>([]);
  const [tagged, setTagged] = useState<UserLite[]>([]);
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const objectUrls = useRef<string[]>([]);

  useEffect(() => () => objectUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!tagQuery.trim()) { setTagResults([]); return; }
    let alive = true;
    const timer = window.setTimeout(() => {
      api<{ users: UserLite[] }>("/search?q=" + encodeURIComponent(tagQuery.trim()))
        .then((result) => {
          if (alive) setTagResults(result.users.slice(0, 6));
        })
        .catch(() => {
          if (alive) setTagResults([]);
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [tagQuery]);

  const clearDraft = () => {
    setFiles([]);
    setCaption("");
    setLocation("");
    setExternalLink("");
    setProductName("");
    setProductPrice("");
    setProductUrl("");
    setFilter("none");
    setCommentsOff(false);
    setHideLikes(false);
    setHideShareCount(false);
    setAiLabel(false);
    setShareToStory(false);
    setAudience("everyone");
    setPrompt("");
    setPollQuestion("");
    setPollOptions(["", ""]);
    setOverlayText("");
    setAudioFile(null);
    setCropMode("cover");
    setPostSize("1:1");
    setTextMode(false);
    setTagged([]);
    setSelected(0);
    setErr("");
    setShowMore(false);
    setStep("camera");
  };

  const changeTab = (next: Tab) => {
    if (busy) return;
    if (next === "live") {
      setTab("live");
      setStep("camera");
      setFiles([]);
      setErr("");
      return;
    }
    setTab(next);
    clearDraft();
  };

  const addFiles = async (list: FileList | File[]) => {
    const valid = [...list].filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
    if (!valid.length) { app.toast("Choose a photo or video from your gallery."); return; }
    if (valid.some((file) => file.size > 50 * 1024 * 1024)) { app.toast("Each file must be 50 MB or smaller."); return; }

    let chosenTab = tab;
    let chosenFiles = valid;
    if (tab === "post") {
      const portraitVideo = valid.length === 1 && valid[0].type.startsWith("video/")
        ? (await videoIsPortrait(valid[0]) ? valid[0] : null)
        : null;
      if (portraitVideo) {
        chosenTab = "clip";
        chosenFiles = [portraitVideo];
        setTab("clip");
        app.toast("Portrait video detected — switching to Clips.");
      } else {
        chosenFiles = valid.slice(0, 10);
        if (valid.length > 10) app.toast("Posts support up to 10 media items. The first 10 were selected.");
      }
    } else if (tab === "clip") {
      const video = valid.find((file) => file.type.startsWith("video/"));
      if (!video) { app.toast("A Clip needs a video. Choose a video file."); return; }
      chosenFiles = [video];
    } else {
      chosenFiles = valid.slice(0, 5);
      if (valid.length > 5) app.toast("Stories support up to 5 items in one upload.");
    }

    const made = chosenFiles.map((file) => {
      const url = URL.createObjectURL(file);
      objectUrls.current.push(url);
      return { file, url, type: file.type.startsWith("video/") ? "video" as const : "image" as const };
    });
    if (chosenTab === "post") {
      setFiles((current) => [...current, ...made].slice(0, 10));
    } else {
      setFiles(made);
    }
    setStep("edit");
    setSelected(0);
    setErr("");
  };

  const removeFile = (index: number) => {
    setFiles((current) => current.filter((_, i) => i !== index));
    setSelected((current) => Math.max(0, Math.min(current, files.length - 2)));
  };

  const selectTag = (user: UserLite) => {
    if (tagged.some((item) => item.id === user.id)) return;
    setTagged((current) => [...current, user].slice(0, 10));
    setCaption((current) => (current.trim() ? current.trimEnd() + " @" + user.username + " " : "@" + user.username + " "));
    setTagQuery("");
    setTagResults([]);
  };

  const upload = async () => {
    if (busy) return;
    if (tab === "live") return;
    const hasProductDetails = !!(productName.trim() || productPrice.trim() || productUrl.trim());
    if (tab !== "vibe" && hasProductDetails) {
      if (!productName.trim() || !productUrl.trim()) {
        setErr("A product name and secure product URL are both required.");
        return;
      }
      try {
        if (new URL(productUrl.trim()).protocol !== "https:") throw new Error("Use an HTTPS product URL.");
      } catch {
        setErr("Enter a valid HTTPS product URL.");
        return;
      }
    }
    setBusy(true);
    setErr("");
    setProg(0);
    try {
      if (tab === "vibe") {
        if (textMode) {
          await api("/stories", { body: { type: "text", text: caption, bg: GRADIENTS[bg] } });
        } else {
          for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const blob = file.type === "image" ? await compressImage(file.file, 1280) : file.file;
            const media = await uploadFile(blob, (part) => setProg((i + part) / files.length));
            await api("/stories", { body: { type: media.type, url: media.url, text: caption } });
          }
        }
        app.patchSummary((current) => ({ archived: (current?.archived ?? 0) + (textMode ? 1 : files.length) }));
        emit("gs:stories");
        app.toast("Your story is live.");
        onClose();
        return;
      }

      const media: { url: string; type: string }[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const blob = file.type === "image" ? await compressImage(file.file, 1600) : file.file;
        const result = await uploadFile(blob, (part) => setProg((i + part * 0.8) / (files.length + (audioFile ? 1 : 0.2))));
        media.push({ url: result.url, type: result.type });
      }
      let audioUrl = initialAudio?.url ?? "";
      if (audioFile) {
        const audio = await uploadFile(audioFile, (part) => setProg(Math.min(.98, .85 + part * .13)));
        audioUrl = audio.url;
      }

      const metadata = {
        audience,
        externalLink,
        productTag: productName.trim() && productUrl.trim() ? { name: productName.trim(), price: productPrice.trim(), url: productUrl.trim() } : null,
        aiLabel,
        hideShareCount,
        prompt,
        pollQuestion,
        pollOptions: pollOptions.map((value) => value.trim()).filter(Boolean),
        overlayText,
        taggedUsernames: tagged.map((user) => user.username),
        audioUrl,
        audioLabel: audioFile?.name ?? initialAudio?.label ?? "",
        audioSourcePostId: initialAudio?.sourcePostId ?? 0,
        ...(tab === "post" ? { aspect: postSize } : {}),
      };
      await api("/posts", {
        body: {
          kind: tab === "clip" ? "reel" : "post",
          caption,
          location,
          filter,
          commentsOff,
          hideLikes,
          media,
          metadata,
        },
      });
      if (shareToStory && media[0]) {
        await api("/stories", { body: { type: media[0].type, url: media[0].url, text: caption.slice(0, 280) } });
        app.patchSummary((current) => ({ archived: (current?.archived ?? 0) + 1 }));
        emit("gs:stories");
      }
      emit("gs:posted");
      app.toast(tab === "clip" ? "Your Clip is live." : "Your post is live.");
      onClose();
    } catch (error) {
      setErr((error as Error).message || "Upload failed. Try again.");
      setBusy(false);
      setProg(0);
    }
  };

  const ready = tab === "live" || (tab === "vibe" && textMode ? !!caption.trim() : files.length > 0);
  const current = files[selected];
  const mediaFilter = FILTERS[filter]?.css ?? "none";
  const previewAspect = tab === "post" ? (postSize === "4:5" ? "4 / 5" : "1 / 1") : "9 / 16";

  if (tab === "live") {
    return (
      <Modal onClose={onClose} width={720} title="Create" className="creator-fullscreen">
        <div className="creator-shell creator-live">
          <LiveStudio onClose={onClose} />
          <nav className="creator-modebar" aria-label="Create mode">
            {([
              ["post", "Post", "image"],
              ["clip", "Clips", "clips"],
              ["vibe", "Story", "camera"],
              ["live", "Live", "radio"],
            ] as const).map(([key, label, icon]) => (
              <button key={key} type="button" className={tab === key ? "on" : ""} aria-pressed={tab === key} onClick={() => changeTab(key)}>
                <Icon n={icon} /><span>{label}</span>
              </button>
            ))}
          </nav>
        </div>
      </Modal>
    );
  }

  const goBackStep = () => {
    if (busy) return;
    if (step === "camera") onClose();
    else setStep(step === "details" ? "edit" : "camera");
  };

  return (
    <Modal onClose={goBackStep} width={720} title="Create" className="creator-fullscreen">
      <div className={"creator-shell creator-" + step}>
        <header className="creator-header">
          <button className="ib" type="button" onClick={goBackStep} aria-label={step === "camera" ? "Close" : "Back"}>
            <Icon n={step === "camera" ? "close" : "back"} />
          </button>
          <b>{step === "camera" ? "Create" : step === "edit" ? (tab === "vibe" ? "Edit story" : tab === "clip" ? "Edit Clip" : "Edit post") : tab === "vibe" ? "Add to story" : "New post"}</b>
          {step === "edit" ? <button className="creator-next" type="button" disabled={!ready} onClick={() => setStep("details")}>Next <Icon n="chevron-down" /></button> : step === "details" ? <span className="creator-step-label">Share details</span> : <button className="creator-gallery" type="button" onClick={() => input.current?.click()}><Icon n="image" /> Gallery</button>}
        </header>

        {step === "camera" && (
          <div className="creator-camera"
            onTouchStart={(event) => { (event.currentTarget as HTMLDivElement).dataset.touchY = String(event.touches[0]?.clientY ?? 0); }}
            onTouchEnd={(event) => {
              const start = Number((event.currentTarget as HTMLDivElement).dataset.touchY || 0);
              const end = event.changedTouches[0]?.clientY ?? start;
              if (start - end > 65) input.current?.click();
            }}
          >
            <div className="creator-camera-preview">
              {tab === "vibe" ? <ClipRecorder key="story" mode="story" onRecorded={(file) => { void addFiles([file]); }} /> :
               tab === "clip" ? <ClipRecorder key="clip" audioUrl={initialAudio?.url} audioLabel={initialAudio?.label} onRecorded={(file) => { void addFiles([file]); }} /> :
               <ClipRecorder key="post" mode="post" onRecorded={(file) => { void addFiles([file]); }} />}
            </div>
            {tab === "vibe" && <button className="btn" type="button" onClick={() => { setTextMode(true); setStep("edit"); }}>Create text-only story</button>}
            <input
              ref={input}
              type="file"
              hidden
              multiple={tab === "post" || tab === "vibe"}
              accept={tab === "clip" ? "video/*" : "image/*,video/*"}
              onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }}
            />
          </div>
        )}

        {step === "edit" && (
          <div className="creator-edit">
            <div className="creator-preview-wrap">
              {tab === "vibe" && textMode ? (
                <div className="creator-media-preview creator-portrait-preview" style={{ background: GRADIENTS[bg] }}>
                  <textarea value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="What's on your mind?" maxLength={280} />
                </div>
              ) : current ? (
                <div className="creator-media-preview" style={{ aspectRatio: previewAspect, maxHeight: tab === "post" ? "min(58dvh,520px)" : "min(68dvh,620px)", ["--creator-fit" as string]: cropMode }}>
                  {current.type === "video"
                    ? <video src={current.url} controls playsInline style={{ filter: mediaFilter }} />
                    : <img src={current.url} alt="Selected media preview" style={{ filter: mediaFilter }} />}
                  {overlayText && <span className="creator-overlay-text">{overlayText}</span>}
                  {files.length > 1 && <small className="creator-count">{selected + 1}/{files.length}</small>}
                </div>
              ) : null}
            </div>
            {tab === "post" && (
              <div className="creator-size-row">
                <span className="creator-ratio"><Icon n="crop" size={14} /> Post size</span>
                <div className="creator-size-pick" role="group" aria-label="Post size">
                  <button type="button" className={postSize === "1:1" ? "on" : ""} aria-pressed={postSize === "1:1"} onClick={() => setPostSize("1:1")}>1:1</button>
                  <button type="button" className={postSize === "4:5" ? "on" : ""} aria-pressed={postSize === "4:5"} onClick={() => setPostSize("4:5")}>4:5</button>
                </div>
              </div>
            )}
            {files.length > 1 && (
              <div className="creator-thumbnails">
                {files.map((file, index) => <button type="button" key={file.url} className={selected === index ? "on" : ""} onClick={() => setSelected(index)}>
                  {file.type === "video" ? <video src={file.url} muted /> : <img src={file.url} alt="" />}
                  <span>{index + 1}</span>
                </button>)}
                {files.length < (tab === "post" ? 10 : 5) && <button type="button" className="creator-add-media" onClick={() => input.current?.click()}><Icon n="plus" /></button>}
              </div>
            )}
            <input
              ref={input}
              type="file"
              hidden
              multiple={tab === "post" || tab === "vibe"}
              accept={tab === "clip" ? "video/*" : "image/*,video/*"}
              onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }}
            />
            <div className="creator-tools">
              {tab === "clip" && <span className="creator-ratio"><Icon n="crop" size={14} /> 9:16 vertical</span>}
              {tab === "post" && <button type="button" className={"creator-fit-button" + (cropMode === "contain" ? " on" : "")} onClick={() => setCropMode(cropMode === "cover" ? "contain" : "cover")}><Icon n="crop" /> {cropMode === "cover" ? "Crop" : "Fit"}</button>}
              {Object.entries(FILTERS).map(([key, value]) => <button key={key} type="button" className={filter === key ? "on" : ""} onClick={() => setFilter(key)}><span style={{ backgroundImage: current ? "url(" + current.url + ")" : undefined, filter: value.css }} />{value.label}</button>)}
            </div>
            <div className="creator-edit-bottom">
              <label className="creator-overlay-input"><Icon n="type" size={16} /><input value={overlayText} onChange={(event) => setOverlayText(event.target.value)} maxLength={140} placeholder="Add text on media (optional)" /></label>
              <button className="btn" type="button" onClick={() => audioInput.current?.click()}><Icon n="volume" /> {audioFile ? "Audio added" : "Add audio"}</button>
              <input ref={audioInput} hidden type="file" accept="audio/*" onChange={(event) => setAudioFile(event.target.files?.[0] ?? null)} />
              {audioFile && <button type="button" className="creator-remove-audio" onClick={() => setAudioFile(null)}>Remove audio · {audioFile.name}</button>}
              {files.length > 0 && <button type="button" className="creator-add-more" onClick={() => input.current?.click()}><Icon n="plus" /> Add media</button>}
            </div>
          </div>
        )}

        {step === "details" && (
          <div className="creator-details">
            <div className="creator-detail-preview">
              {current && (current.type === "video" ? <video src={current.url} muted playsInline /> : <img src={current.url} alt="" />)}
              <span>{tab === "vibe" ? "Story · 24 hours" : tab === "clip" ? "Clip · Clips" : "Post · " + (postSize === "4:5" ? "4:5 portrait" : "1:1 square")}</span>
            </div>
            <div className="creator-detail-fields">
              <label className="creator-field"><b>{tab === "vibe" ? "Add a caption" : "Write a caption"}</b><textarea value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Write a caption… #hashtags and @mentions" maxLength={tab === "vibe" ? 280 : 2200} /></label>
              <div className="creator-field-meta">{caption.length}/{tab === "vibe" ? 280 : 2200}</div>
              {tab !== "vibe" && (
                <>
                  <label className="creator-field"><b><Icon n="pin" size={14} /> Add location</b><input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Where was this taken?" maxLength={80} /></label>
                  <label className="creator-field"><b><Icon n="link" size={14} /> Add link</b><input value={externalLink} onChange={(event) => setExternalLink(event.target.value)} placeholder="https://example.com" maxLength={500} /></label>
                  <div className="creator-field">
                    <b><Icon n="shopping-bag" size={14} /> Tag a product</b>
                    <input value={productName} onChange={(event) => setProductName(event.target.value)} placeholder="Product name" maxLength={80} />
                    <div className="creator-product-row">
                      <input value={productPrice} onChange={(event) => setProductPrice(event.target.value)} placeholder="Price (optional)" maxLength={40} />
                      <input value={productUrl} onChange={(event) => setProductUrl(event.target.value)} placeholder="Secure product URL (https://…)" maxLength={500} />
                    </div>
                    <small className="sub">People can open your external store. Pinclips doesn&apos;t process payments.</small>
                    {productName.trim() && productUrl.trim() && <button type="button" className="creator-text-button" onClick={() => { setProductName(""); setProductPrice(""); setProductUrl(""); }}>Remove product tag</button>}
                  </div>
                  <div className="creator-field">
                    <b><Icon n="at" size={14} /> Tag people</b>
                    <input value={tagQuery} onChange={(event) => setTagQuery(event.target.value)} placeholder="Search usernames…" />
                    {tagResults.length > 0 && <div className="creator-tag-results">{tagResults.map((user) => <button type="button" key={user.id} onClick={() => selectTag(user)}><Avatar u={user} size={30} /><span>@{user.username}</span><Icon n="plus" size={14} /></button>)}</div>}
                    {tagged.length > 0 && <div className="creator-tagged">{tagged.map((user) => <button key={user.id} type="button" onClick={() => setTagged((items) => items.filter((item) => item.id !== user.id))}>@{user.username} ×</button>)}</div>}
                  </div>
                  <div className="creator-option-row"><span>Audience</span><select value={audience} onChange={(event) => setAudience(event.target.value as "everyone" | "followers")}><option value="everyone">Everyone</option><option value="followers">Followers</option></select></div>
                  <label className="creator-field"><b>Poll (optional)</b><input value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} placeholder="Ask your followers a question…" maxLength={120} />
                    {pollQuestion && pollOptions.map((option, index) => <input key={index} value={option} onChange={(event) => setPollOptions((items) => items.map((item, i) => i === index ? event.target.value : item))} placeholder={"Option " + (index + 1)} maxLength={60} />)}
                    {pollQuestion && pollOptions.length < 4 && <button type="button" className="creator-text-button" onClick={() => setPollOptions((items) => [...items, ""])}>+ Add option</button>}
                  </label>
                  <label className="creator-field"><b>Prompt (optional)</b><input value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Add a prompt for your post…" maxLength={160} /></label>
                  <label className="creator-switch"><span>AI-generated content label</span><button type="button" role="switch" aria-checked={aiLabel} className={aiLabel ? "on" : ""} onClick={() => setAiLabel(!aiLabel)} /></label>
                  <label className="creator-switch"><span>Share this post to your story</span><button type="button" role="switch" aria-checked={shareToStory} className={shareToStory ? "on" : ""} onClick={() => setShareToStory(!shareToStory)} /></label>
                  <button className="creator-more-toggle" type="button" onClick={() => setShowMore(!showMore)}>{showMore ? "Hide more options" : "More options"} <Icon n="chevron-down" /></button>
                  {showMore && (
                    <div className="creator-more-options">
                      <label className="creator-switch"><span>Turn off commenting</span><button type="button" role="switch" aria-checked={commentsOff} className={commentsOff ? "on" : ""} onClick={() => setCommentsOff(!commentsOff)} /></label>
                      <label className="creator-switch"><span>Hide like count on this post</span><button type="button" role="switch" aria-checked={hideLikes} className={hideLikes ? "on" : ""} onClick={() => setHideLikes(!hideLikes)} /></label>
                      <label className="creator-switch"><span>Hide share count on this post</span><button type="button" role="switch" aria-checked={hideShareCount} className={hideShareCount ? "on" : ""} onClick={() => setHideShareCount(!hideShareCount)} /></label>
                    </div>
                  )}
                </>
              )}
              {err && <p className="err">{err}</p>}
              {busy && <div className="upl"><i style={{ width: Math.max(4, prog * 100) + "%" }} /></div>}
              <button className="btn creator-share-button" type="button" disabled={!ready || busy || (tab === "vibe" && !textMode && files.length === 0)} onClick={() => void upload()}>
                {busy ? "Uploading " + Math.round(prog * 100) + "%" : tab === "vibe" ? "Share story" : tab === "clip" ? "Share Clip" : "Share post"}
              </button>
            </div>
          </div>
        )}

        {step === "camera" && <nav className="creator-modebar" aria-label="Create mode">
          {([
            ["post", "Post", "image"],
            ["clip", "Clips", "clips"],
            ["vibe", "Story", "camera"],
            ["live", "Live", "radio"],
          ] as const).map(([key, label, icon]) => <button key={key} type="button" className={tab === key ? "on" : ""} aria-pressed={tab === key} onClick={() => changeTab(key)}><Icon n={icon} /><span>{label}</span></button>)}
        </nav>}
      </div>
    </Modal>
  );
}
