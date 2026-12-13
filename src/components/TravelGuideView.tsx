import { Compass, ExternalLink, MapPin, Plane, Sun, Umbrella } from 'lucide-react';

const MUNICIPALITIES = [
  {
    name: 'Basco (Provincial Capital)',
    island: 'Batan Island',
    summary:
      'Primary aviation gateway (Basco Airport, BSO / RPUO) overlooking Mount Iraya and the West Philippine Sea. Home to Naidi Hills Lighthouse, Rolling Hills, and Valugan Boulder Beach.',
  },
  {
    name: 'Mahatao',
    island: 'Batan Island',
    summary:
      'Historic coastal town featuring San Carlos Borromeo Church, Diura Fishing Village, and Tayid Lighthouse overlooking Pacific-facing swells.',
  },
  {
    name: 'Ivana',
    island: 'Batan Island',
    summary:
      'Main southern jump-off port (San Jose de Ivana Seaport) for motorbanca / falowa crossings to Sabtang Island, plus the House of Dakay and Honesty Coffee Shop.',
  },
  {
    name: 'Uyugan',
    island: 'Batan Island',
    summary:
      'Southernmost municipality of Batan Island known for Marlboro Country (Racuh a Payaman), Alapad Pass, and exposed ridge winds.',
  },
  {
    name: 'Sabtang',
    island: 'Sabtang Island',
    summary:
      'Reached by short sea crossing from Ivana Port (weather and Philippine Coast Guard clearance permitting). Famous for Savidug and Chavayan traditional stone houses and Morong Beach.',
  },
  {
    name: 'Itbayat',
    island: 'Itbayat Island',
    summary:
      'Northernmost inhabited island of the Philippines, served by Itbayat Airport (RPUY) and weather-dependent sea crossings from Basco across the deep Balintang/Bashi approaches.',
  },
];

const SEASONS = [
  {
    name: 'Amihan (Northeast Monsoon · Nov – Feb)',
    profile:
      'Cooler temperatures (often 18–24°C), brisk persistent northeasterly winds, frequent passing mist/showers, and elevated swells along northern/eastern coasts.',
  },
  {
    name: 'Dry / Transition Window (Mar – May)',
    profile:
      'Typically calmer seas, clearer skies, and warmer daytime highs (27–32°C), making it the most popular period for inter-island Sabtang and Itbayat visits.',
  },
  {
    name: 'Habagat & Typhoon Season (Jun – Oct)',
    profile:
      'Higher humidity, southwesterly monsoon surges, and elevated tropical cyclone frequency in the Luzon Strait. Flexible travel buffers and close DOST-PAGASA monitoring are essential.',
  },
];

const OFFICIAL_RESOURCES = [
  {
    name: 'DOST-PAGASA Official Weather & Tropical Cyclone Bulletins',
    url: 'https://www.pagasa.dost.gov.ph/',
    role: 'Official Philippine meteorological authority, typhoon signals (TCWS), rainfall & gale warnings.',
  },
  {
    name: 'Civil Aviation Authority of the Philippines (CAAP)',
    url: 'https://caap.gov.ph/',
    role: 'Official aviation regulation, airport operations, and airspace notices.',
  },
  {
    name: 'Philippine Airlines (PAL / PAL Express) Flight Status',
    url: 'https://www.philippineairlines.com/en/flight-status',
    role: 'Verify real-time Manila/Clark – Basco schedules, boarding, and rebooking notices.',
  },
  {
    name: 'Philippine Coast Guard (PCG)',
    url: 'https://coastguard.gov.ph/',
    role: 'Official maritime safety authority governing Sabtang and Itbayat boat departures.',
  },
  {
    name: 'Department of Tourism (DOT) Philippines',
    url: 'https://beta.tourism.gov.ph/',
    role: 'Official Philippine tourism advisories and accredited destination guidance.',
  },
];

const FAQS = [
  {
    q: 'Why do Batanes flights sometimes face weather delays even when Manila is sunny?',
    a: 'Basco Airport (RPUO) sits at the northern edge of the Luzon Strait next to Mount Iraya. Localized crosswinds, wind shear, low ceilings, or monsoon squalls at Basco can occur independently of fair weather in Metro Manila or Clark. Always inspect both departure and arrival weather on the Flight Weather page.',
  },
  {
    q: 'Does Batanes SkyGuard AI confirm whether my flight or Sabtang boat will operate?',
    a: 'No. SkyGuard AI provides transparent meteorological telemetry and AI interpretation only. Official flight dispatch belongs solely to airlines and CAAP, while sea crossings are governed strictly by the Philippine Coast Guard (PCG) and PAGASA.',
  },
  {
    q: 'Why are no local phone numbers, boat fares, or fixed flight schedules listed here?',
    a: 'Batanes transport schedules, local tourism fees, and contact numbers change frequently. SkyGuard AI intentionally avoids publishing unverified static prices, timetables, or unconfirmed phone numbers—use the verified official links below.',
  },
  {
    q: 'Do I need an account to use the Trip Planner or AI Assistant?',
    a: 'No. All forecasts, interactive radar/satellite maps, flight weather comparisons, trip briefings, marine reports, AI capabilities, and PDF/CSV downloads are 100% open to the public without registration or sign-in.',
  },
];

export function TravelGuideView() {
  return (
    <div className="space-y-8">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
          Public Batanes Travel &amp; Weather Preparedness Guide
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Destination overview, airports, 6 municipalities, seasonal weather regimes, packing guidance, and verified official links
        </p>
      </div>

      {/* Airports & Connections */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F4C81] dark:text-[#70E9CE]">
            <Plane className="w-4 h-4" />
            <span>Airports &amp; Air Connections</span>
          </div>
          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <li>
              <strong>Basco Airport (BSO / RPUO):</strong> Main commercial gateway on Batan Island
              with turboprop connections from Manila (NAIA / MNL) and Clark (CRK). Runway 06/24 sits
              close to Mount Iraya and open coastal winds.
            </li>
            <li>
              <strong>Itbayat Airport (RPUY):</strong> Feeder airstrip serving northern Itbayat
              Island via light aircraft flights from Basco (subject to strict visual/wind limits).
            </li>
            <li>
              <em>Always check live airline advisories directly before heading to the terminal; schedules vary seasonally.</em>
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#006E70] dark:text-[#70E9CE]">
            <Compass className="w-4 h-4" />
            <span>Inter-Island Sea Crossings &amp; Local Preparedness</span>
          </div>
          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <li>
              <strong>Ivana ↔ Sabtang:</strong> Short boat crossing across the Sabtang Channel. Early
              morning departures are typically preferred before afternoon winds build.
            </li>
            <li>
              <strong>Basco ↔ Itbayat:</strong> Open-sea Luzon Strait crossing requiring calm swell
              conditions and explicit Philippine Coast Guard clearance.
            </li>
            <li>
              <strong>Weather Flexibility:</strong> Plan at least 1–2 buffer days when scheduling
              connecting international flights out of Manila or Clark.
            </li>
          </ul>
        </div>
      </section>

      {/* Six Municipalities of Batanes */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-[#08243B] dark:text-white flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#0F4C81] dark:text-[#70E9CE]" />
          <span>Six Municipalities of Batanes</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {MUNICIPALITIES.map((m) => (
            <article
              key={m.name}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#006E70] dark:text-[#70E9CE]">
                {m.island}
              </div>
              <h3 className="text-sm font-bold text-[#08243B] dark:text-white">{m.name}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {m.summary}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Seasonal Weather Overview */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-[#08243B] dark:text-white flex items-center gap-2">
          <Sun className="w-4 h-4 text-amber-600" />
          <span>Seasonal Weather Overview</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {SEASONS.map((s) => (
            <div
              key={s.name}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
            >
              <h3 className="text-sm font-bold text-[#0F4C81] dark:text-[#70E9CE]">{s.name}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {s.profile}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Packing & Weather Checklist */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <h2 className="text-base font-bold text-[#08243B] dark:text-white flex items-center gap-2">
          <Umbrella className="w-4 h-4 text-[#006E70]" />
          <span>Batanes Weather-Smart Packing Essentials</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700 dark:text-slate-300">
          <div>• Windproof jacket / rain poncho (strong coastal gusts invert umbrellas)</div>
          <div>• Non-slip closed walking shoes for wet limestone steps and hills</div>
          <div>• Waterproof dry bag for phones, cameras, and travel documents</div>
          <div>• Chin-strap sun hat, reef-safe SPF sunscreen, and UV eyewear</div>
          <div>• High-capacity power bank and offline copies of itineraries</div>
          <div>• Compact luggage aligned with turboprop baggage weight limits</div>
        </div>
      </section>

      {/* Verified Official Links */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <h2 className="text-base font-bold text-[#08243B] dark:text-white">
          Verified Official Government &amp; Transport Portals
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {OFFICIAL_RESOURCES.map((res) => (
            <div
              key={res.url}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-bold text-[#08243B] dark:text-white">{res.name}</div>
                <div className="text-slate-500 dark:text-slate-400">{res.role}</div>
              </div>
              <a
                href={res.url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline shrink-0"
              >
                <span>Open Official Site</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-[#08243B] dark:text-white">
          Frequently Asked Questions
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {FAQS.map((item) => (
            <div
              key={item.q}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5"
            >
              <h3 className="text-sm font-bold text-[#08243B] dark:text-white">{item.q}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
