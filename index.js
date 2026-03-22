/**
 * ============================================================
 * SYSTEM 2 — Smart Ad Traffic Router + 35% Split Traffic
 * Cloudflare Worker (Cookie-based — KV লাগবে না)
 * ============================================================
 *
 * লজিক:
 * - প্রতি ক্লিকে প্রথমে 35% split check (visitor cookie দিয়ে)
 *     35% → Split Links rotate (Adsterra/Monetag Smartlink)
 *     65% → Country-based routing:
 *       Low CPM → ১ম ক্লিক Monetag 1, ২য় Monetag 2, ৩য়+ Adsterra rotate
 *       High CPM → Adsterra Smartlink rotate
 * - ৩০ মিনিট পর reset হয়
 * - KV Storage লাগে না — শুধু worker.js upload করলেই হয়
 *
 * ============================================================
 * ⚙️ নিচের লিংকগুলো তোমার আসল লিংক দিয়ে বদলাও:
 * ============================================================
 */

// ✅ MONETAG লিংক (Low CPM দেশের জন্য)
const MONETAG_LINKS = [
  "https://omg10.com/4/9557043",  // ← Monetag Link 1 বসাও
  "https://omg10.com/4/9632333",  // ← Monetag Link 2 বসাও
];

// ✅ ADSTERRA Smartlink (High CPM + Low CPM ৩য়+ ক্লিকের জন্য)
const ADSTERRA_LINKS = [
  "https://gravelsemesterflourish.com/y4paarhqpq?key=9bae21569190fe04f8ffa265db579c14",  // ← Adsterra Smartlink 1 বসাও
  "https://gravelsemesterflourish.com/eigxkw2g?key=3bd93deb8a1f09057af6fb0bb56ef3fa",  // ← Adsterra Smartlink 2 বসাও
  "https://gravelsemesterflourish.com/yix30i5w?key=1cb3eebab981c2b76892e4cfaeec07bc",  // ← Adsterra Smartlink 3 বসাও
];

// ✅ 35% SPLIT লিংক (সব দেশের ৩৫% ক্লিক এখানে যাবে)
const SPLIT_LINKS = [
  "https://gravelsemesterflourish.com/u4a1kbb0?key=bf22166d65a7e5e50a1fdccc3935e29b",  // ← Split Adsterra Smartlink বসাও
  "https://omg10.com/4/9632332",   // ← Split Monetag Smartlink বসাও
];

// ============================================================
// Low CPM Country List (CPM < $0.50 — তোমার Adsterra data থেকে)
// ============================================================
const LOW_CPM_COUNTRIES = new Set([
  "IN","EG","DZ","VE","AL","YE","GT","SY","LY","PS",
  "UA","NI","SV","CU","TT","LA","GY","BZ","FJ","SR",
  "BW","BT","BS","TL","XK","SC","AW","NE","SB","LC",
  "TG","GU","MQ","BB","AG","KY","SX","IR","GD","VG",
  "DM","FO","VI","BQ","GW","JE","PW","KN","TC","GQ",
  "DJ","AI","GI","WF","ST","MP","NR","TV","MC",
]);

// Cookie নাম ও reset সময়
const COOKIE_MAIN  = "arc";   // main click counter
const COOKIE_SPLIT = "ars";   // split counter (35% track করতে)
const RESET_SECONDS = 30 * 60; // ৩০ মিনিট

function parseCookie(header) {
  const result = {};
  if (!header) return result;
  header.split(";").forEach(part => {
    const [k, ...v] = part.trim().split("=");
    if (k) result[k.trim()] = decodeURIComponent(v.join("="));
  });
  return result;
}

export default {
  async fetch(request) {
    try {
      const cookieHeader = request.headers.get("Cookie") || "";
      const cookies = parseCookie(cookieHeader);

      // ── 35% SPLIT LOGIC ──────────────────────────────────────
      // visitor-এর global click count দিয়ে 35% ঠিক করা হয়
      // প্রতি ১০০ ক্লিকের মধ্যে ১ম ৩৫টা split-এ যাবে
      const splitCount = parseInt(cookies[COOKIE_SPLIT] || "0");
      const newSplitCount = splitCount + 1;
      const splitSlot = newSplitCount % 100;

      const responseHeaders = new Headers({
        "Cache-Control": "no-store",
      });

      // Split cookie আপডেট
      responseHeaders.append(
        "Set-Cookie",
        `${COOKIE_SPLIT}=${newSplitCount}; Max-Age=${RESET_SECONDS}; Path=/; SameSite=None; Secure`
      );

      if (splitSlot > 0 && splitSlot <= 35) {
        // 35% → Split Links rotate
        const splitIdx = (newSplitCount - 1) % SPLIT_LINKS.length;
        responseHeaders.set("Location", SPLIT_LINKS[splitIdx]);
        return new Response(null, { status: 302, headers: responseHeaders });
      }

      // ── COUNTRY-BASED ROUTING (65%) ──────────────────────────
      const country = request.cf?.country || "XX";
      const isLowCPM = LOW_CPM_COUNTRIES.has(country);

      const clickCount = parseInt(cookies[COOKIE_MAIN] || "0");
      const newCount = clickCount + 1;

      // Main cookie আপডেট
      responseHeaders.append(
        "Set-Cookie",
        `${COOKIE_MAIN}=${newCount}; Max-Age=${RESET_SECONDS}; Path=/; SameSite=None; Secure`
      );

      let destination;
      if (isLowCPM) {
        if (newCount === 1) {
          destination = MONETAG_LINKS[0];
        } else if (newCount === 2) {
          destination = MONETAG_LINKS[1];
        } else {
          const idx = (newCount - 3) % ADSTERRA_LINKS.length;
          destination = ADSTERRA_LINKS[idx];
        }
      } else {
        const idx = (newCount - 1) % ADSTERRA_LINKS.length;
        destination = ADSTERRA_LINKS[idx];
      }

      responseHeaders.set("Location", destination);
      return new Response(null, { status: 302, headers: responseHeaders });

    } catch (err) {
      return new Response(null, {
        status: 302,
        headers: { "Location": ADSTERRA_LINKS[0] },
      });
    }
  },
};
