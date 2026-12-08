import test from "node:test";
import assert from "node:assert/strict";
import {
  filterArticlesForDay,
  fetchTodayNews,
  getLocalDayKey,
  normalizeEuronewsFeed,
  normalizeEuronewsTimeline,
  normalizeNewsResponse,
} from "../news.mjs";

test("keeps only today's news and treats missing dates as newly received", () => {
  const today = new Date(2026, 11, 8, 12);
  const articles = [
    { id: "today", publishedAt: new Date(2026, 11, 8, 9).toISOString() },
    { id: "yesterday", publishedAt: new Date(2026, 11, 7, 23, 59).toISOString() },
    { id: "tomorrow", publishedAt: new Date(2026, 11, 9, 0, 1).toISOString() },
    { id: "undated", publishedAt: "" },
    { id: "unparseable", publishedAt: "date inconnue" },
  ];

  assert.equal(getLocalDayKey(today), "2026-12-08");
  assert.deepEqual(
    filterArticlesForDay(articles, today).map((article) => article.id),
    ["today", "undated", "unparseable"],
  );
});

test("uses the first Euronews RSS item as the lead story", () => {
  const articles = normalizeEuronewsFeed(`
    <rss><channel>
      <item>
        <title>Premier titre &amp; actualité</title>
        <link>https://fr.euronews.com/2026/12/06/une</link>
        <guid>story-1</guid>
        <description><![CDATA[Résumé <b>important</b>]]></description>
        <pubDate>Sun, 06 Dec 2026 15:38:00 +0100</pubDate>
        <media:content url="https://images.euronews.com/lead.jpg" />
      </item>
      <item><title>Deuxième titre</title><link>https://fr.euronews.com/second</link></item>
    </channel></rss>
  `);
  assert.equal(articles[0].title, "Premier titre & actualité");
  assert.equal(articles[0].summary, "Résumé important");
  assert.equal(articles[0].imageUrl, "https://images.euronews.com/lead.jpg");
  assert.equal(articles[0].source, "Euronews");
  assert.equal(articles[1].title, "Deuxième titre");
});

test("rejects malformed Euronews RSS and filters unsafe article URLs", () => {
  assert.throws(() => normalizeEuronewsFeed("<feed />"), /format RSS attendu/);
  assert.deepEqual(normalizeEuronewsFeed(`
    <rss><channel>
      <item><title>Bad link</title><link>javascript:alert(1)</link></item>
      <item><title>Valid</title><link>https://fr.euronews.com/valid</link></item>
    </channel></rss>
  `).map((article) => article.title), ["Valid"]);
});

test("normalizes the server-rendered Euronews En continu list", () => {
  const articles = normalizeEuronewsTimeline(`
    <ul>
      <li class="tc-justin-timeline__item">
        <article data-nid="story-42">
          <time class="tc-justin-timeline__article__date" datetime="2026-12-08T15:33:46+01:00"></time>
          <figure><img srcset="/image-small.jpg 160w, /image-large.jpg 480w" alt=""></figure>
          <h2 class="tc-justin-timeline__article__title">
            <a class="tc-justin-timeline__article__link" href="/2026/12/08/une">L’actualité &amp; l&#039;Europe</a>
          </h2>
          <p class="tc-justin-timeline__article__description">Résumé&nbsp;important.</p>
        </article>
      </li>
      <li class="tc-justin-timeline__item">
        <h2><a class="tc-justin-timeline__article__link" href="javascript:alert(1)">Lien invalide</a></h2>
      </li>
    </ul>
  `);

  assert.deepEqual(articles, [{
    id: "story-42",
    title: "L’actualité & l'Europe",
    summary: "Résumé important.",
    source: "Euronews",
    publishedAt: "2026-12-08T15:33:46+01:00",
    imageUrl: "https://fr.euronews.com/image-large.jpg",
    url: "https://fr.euronews.com/2026/12/08/une",
  }]);
});

test("rejects an unexpected Euronews timeline page", () => {
  assert.throws(() => normalizeEuronewsTimeline("<html><body>Indisponible</body></html>"), /liste d’articles attendue/);
});

test("normalizes the expected article shape", () => {
  assert.deepEqual(
    normalizeNewsResponse({
      articles: [{
        id: "one",
        title: "L’actualité du jour",
        description: "Le résumé",
        source: { name: "Briefly" },
        publishedAt: "2026-12-06T09:00:00Z",
        url: "https://example.test/article",
      }],
    }),
    [{
      id: "one",
      title: "L’actualité du jour",
      summary: "Le résumé",
      source: "Briefly",
      publishedAt: "2026-12-06T09:00:00Z",
      imageUrl: "",
      url: "https://example.test/article",
    }],
  );
});

test("accepts a raw list and omits invalid articles", () => {
  assert.deepEqual(
    normalizeNewsResponse([
      { title: "OK", url: "https://example.test/ok" },
      { title: "Missing URL" },
      { url: "https://example.test/no-title" },
      { title: "Bad URL", url: "javascript:alert(1)" },
    ]),
    [{
      id: "https://example.test/ok",
      title: "OK",
      summary: "",
      source: "",
      publishedAt: "",
      imageUrl: "",
      url: "https://example.test/ok",
    }],
  );
});

test("reports an unexpected response schema", () => {
  assert.throws(() => normalizeNewsResponse({ data: [] }), /tableau « articles »/);
});

test("fetches JSON news and reports network, HTTP and JSON errors", async () => {
  const articles = await fetchTodayNews("https://example.test/news", async (_url, options) => {
    assert.equal(options.headers["Cache-Control"], "no-cache");
    assert.equal(options.headers.Pragma, "no-cache");
    return {
      ok: true,
      headers: { get: () => "application/json" },
      text: async () => JSON.stringify([{ title: "Article", url: "https://example.test/story" }]),
    };
  });
  assert.equal(articles[0].title, "Article");

  await assert.rejects(
    fetchTodayNews("https://example.test", async () => { throw new Error("offline"); }),
    /connexion Internet/,
  );
  await assert.rejects(
    fetchTodayNews("https://example.test", async () => ({ ok: false, status: 503 })),
    /503/,
  );
  await assert.rejects(
    fetchTodayNews("https://example.test", async () => ({
      ok: true,
      headers: { get: () => "application/json" },
      text: async () => "{ malformed",
    })),
    /format inattendu/,
  );
});

test("loads the public Euronews RSS feed response", async () => {
  const articles = await fetchTodayNews("https://example.test/feed", async () => ({
    ok: true,
    headers: { get: () => "application/rss+xml" },
    text: async () => "<rss><channel><item><title>À la une</title><link>https://fr.euronews.com/a</link></item></channel></rss>",
  }));
  assert.equal(articles[0].title, "À la une");
});

test("loads the Euronews En continu page response", async () => {
  const articles = await fetchTodayNews("https://example.test/en-continu", async (_url, options) => {
    assert.match(options.headers.Accept, /text\/html/);
    return {
      ok: true,
      headers: { get: () => "text/html; charset=utf-8" },
      text: async () => `
        <li class="tc-justin-timeline__item">
          <a class="tc-justin-timeline__article__link" href="/actualite">Une dépêche</a>
          <p class="tc-justin-timeline__article__description">Un résumé.</p>
        </li>
      `,
    };
  });
  assert.equal(articles[0].title, "Une dépêche");
  assert.equal(articles[0].url, "https://fr.euronews.com/actualite");
});
