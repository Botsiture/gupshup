import Link from "next/link";

export const metadata = {
  title: "Privacy Policy — Pinclips",
  description: "Learn what information Pinclips processes and how it is used.",
};

export default function PrivacyPage() {
  return (
    <main className="privacy-page">
      <Link href="/login" className="privacy-back">← Back to Pinclips</Link>
      <header className="privacy-head">
        <img src="/pixora-brand.jpg" alt="Pinclips" width={42} height={42} />
        <div><h1>Privacy Policy</h1><p className="sub">Last updated: 24 December 2026</p></div>
      </header>
      <section className="privacy-card">
        <p>This policy explains how Pinclips handles information when you create an account and use the social features on the service. It describes the information the app is designed to process; actual handling may also depend on the hosting and infrastructure providers used to operate Pinclips.</p>
      </section>
      <section className="privacy-card">
        <h2>1. Information we collect</h2>
        <ul>
          <li><b>Account details:</b> name, username, email address and password credentials. Passwords are stored as password hashes, not as readable passwords.</li>
          <li><b>Google sign-in:</b> if you choose Google, Pinclips receives your Google account identifier, verified email address and the profile name returned during sign-in.</li>
          <li><b>Content you share:</b> profile details, photos, videos, stories, clips, captions, comments, messages and other content you choose to submit.</li>
          <li><b>Activity and preferences:</b> likes, follows, saves, story views, notifications, privacy settings, reports and related interactions needed to run the features.</li>
          <li><b>Push notification registration:</b> when you enable browser notifications, Pinclips stores that browser&apos;s push-service endpoint and the subscription&apos;s encryption keys so it can deliver notifications to that device. You can disable notifications from Settings; the browser may also provide separate permission controls.</li>
          <li><b>Session and technical data:</b> authentication session information and basic request data needed to keep the service secure and functioning.</li>
        </ul>
      </section>
      <section className="privacy-card">
        <h2>2. How information is used</h2>
        <p>Pinclips uses this information to create and secure accounts, display profiles and shared content, deliver messages and notifications, operate social features, apply your privacy settings, investigate reports and troubleshoot or protect the service. Push subscription information is used only to route notifications to a browser/device that has opted in.</p>
      </section>
      <section className="privacy-card">
        <h2>3. Content visibility and controls</h2>
        <p>Information you publish may be visible to other users according to the audience and privacy settings available in the app. Messages and interactions are processed to provide their respective features. Review your audience settings before sharing personal or sensitive content.</p>
      </section>
      <section className="privacy-card">
        <h2>4. Service providers and connected features</h2>
        <p>Pinclips relies on infrastructure and service providers to host the app, process authentication, store data and deliver the service. When you use Google sign-in, Google processes the authentication request under Google&apos;s own terms and privacy policy. Browser push notifications are routed through the push service selected by your browser; notification payloads are encrypted before delivery, while the push service necessarily receives routing information such as the subscription endpoint.</p>
        <p>Camera face effects use MediaPipe code and model assets loaded from third-party hosting. Face landmarks are processed locally in your browser to draw the effect; a recorded photo or video is uploaded only when you choose to submit it as content. Review the <a href="https://goo.gle/mediapipe-privacy" target="_blank" rel="noreferrer">MediaPipe privacy notice</a> for information about that provider&apos;s own handling of technical or usage data.</p>
        <p>Product tags open external seller websites. Those sites are not operated by Pinclips and their own privacy policies and terms apply after you leave Pinclips.</p>
      </section>
      <section className="privacy-card">
        <h2>5. Security and retention</h2>
        <p>Pinclips uses account authentication, password hashing and session controls. No online service can guarantee absolute security. Information is retained while needed to operate your account and the service, or for legitimate security, legal and operational purposes. Specific deletion timelines may depend on the relevant data and infrastructure provider.</p>
      </section>
      <section className="privacy-card">
        <h2>6. Your choices</h2>
        <p>You can update available profile and privacy settings in the app and choose what content to publish. For an account or data request that cannot be completed in the app, use the app&apos;s available support or reporting route and identify the account concerned. Do not send passwords or authentication codes.</p>
      </section>
      <section className="privacy-card">
        <h2>7. Children</h2>
        <p>Pinclips is not intended for children who are not legally permitted to use the service in their jurisdiction. If you believe a child has provided personal information inappropriately, contact us through the in-app support route.</p>
      </section>
      <section className="privacy-card">
        <h2>8. Changes to this policy</h2>
        <p>We may update this policy as the service changes. The latest version and its update date will be published on this page.</p>
      </section>
    </main>
  );
}
