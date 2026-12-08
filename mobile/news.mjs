function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function getLocalDayKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function filterArticlesForDay(articles, day = new Date()) {
  const dayKey = typeof day === "string" ? day : getLocalDayKey(day);
  return articles.filter((article) => {
    if (!article.publishedAt) return true;
    const publishedDate = new Date(article.publishedAt);
    return Number.isNaN(publishedDate.getTime())
      || getLocalDayKey(publishedDate) === dayKey;
  });
}

function articleUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function articleUrlFromPage(value) {
  try {
    const url = new URL(value, "https://fr.euronews.com");
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function decodeEntities(value) {
  return value
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code) => {
      const point = code[0].toLowerCase() === "x"
        ? parseInt(code.slice(1), 16)
        : Number(code);
      return point <= 0x10ffff ? String.fromCodePoint(point) : "�";
    })
    .replace(/&([a-z]+);/gi, (entity, name) => ({
      amp: "&",
      apos: "'",
      nbsp: " ",
      quot: '"',
      lt: "<",
      gt: ">",
      eacute: "é",
      egrave: "è",
      ecirc: "ê",
      agrave: "à",
      acirc: "â",
      ccedil: "ç",
      ugrave: "ù",
      ucirc: "û",
      icirc: "î",
      iuml: "ï",
      ocirc: "ô",
      oelig: "œ",
      Eacute: "É",
      Egrave: "È",
      Ecirc: "Ê",
      Agrave: "À",
      Ccedil: "Ç",
      Ugrave: "Ù",
      OElig: "Œ",
      rsquo: "’",
      lsquo: "‘",
      rdquo: "”",
      ldquo: "“",
    })[name] ?? entity)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function xmlTag(xml, name) {
  const match = xml.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"));
  return match ? decodeEntities(match[1]) : "";
}

function attribute(markup, name) {
  const match = markup.match(new RegExp(`\\b${name}=["']([^"']*)["']`, "i"));
  return match ? decodeEntities(match[1]) : "";
}

function elementTextByClass(markup, tag, className) {
  const match = markup.match(new RegExp(
    `<${tag}\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/${tag}>`,
    "i",
  ));
  return match ? decodeEntities(match[1]) : "";
}

function imageFromTimelineItem(item) {
  const image = item.match(/<img\b[^>]*>/i)?.[0];
  if (!image) return "";

  const srcset = attribute(image, "srcset");
  if (srcset) {
    const candidates = srcset.split(",").map((candidate) => {
      const match = candidate.trim().match(/^(\S+)(?:\s+(\d+)w)?$/);
      return match ? { url: match[1], width: Number(match[2]) || 0 } : null;
    }).filter(Boolean);
    candidates.sort((left, right) => left.width - right.width);
    const largest = candidates.at(-1)?.url;
    if (largest) return articleUrlFromPage(largest);
  }

  return articleUrlFromPage(
    attribute(image, "data-src")
      || attribute(image, "src")
      || attribute(image, "data-original"),
  );
}

export function normalizeEuronewsFeed(xml) {
  if (typeof xml !== "string" || !/<rss\b/i.test(xml)) {
    throw new Error("Le flux Euronews n’a pas le format RSS attendu.");
  }

  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
    .map(([item], index) => {
      const image = item.match(/<media:content\b[^>]*\burl=["']([^"']+)["'][^>]*\/?>/i);
      const url = articleUrl(xmlTag(item, "link"));
      const title = xmlTag(item, "title");
      return {
        id: xmlTag(item, "guid") || url || `${title}-${index}`,
        title,
        summary: xmlTag(item, "description"),
        source: "Euronews",
        publishedAt: xmlTag(item, "pubDate"),
        imageUrl: image ? articleUrl(decodeEntities(image[1])) : "",
        url,
      };
    })
    .filter((item) => item.title && item.url);
}

export function normalizeEuronewsTimeline(markup) {
  if (typeof markup !== "string" || !/tc-justin-timeline__item/.test(markup)) {
    throw new Error("La page En continu Euronews ne contient pas la liste d’articles attendue.");
  }

  return [...markup.matchAll(
    /<li\b[^>]*class=["'][^"']*\btc-justin-timeline__item\b[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi,
  )]
    .map(([, item], index) => {
      const link = item.match(
        /<a\b[^>]*class=["'][^"']*\btc-justin-timeline__article__link\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i,
      );
      const time = item.match(/<time\b[^>]*>/i)?.[0] || "";
      const url = link ? articleUrlFromPage(attribute(link[0], "href")) : "";
      const title = link ? decodeEntities(link[1]) : "";
      const nid = attribute(item, "data-nid");

      return {
        id: nid || url || `${title}-${index}`,
        title,
        summary: elementTextByClass(item, "p", "tc-justin-timeline__article__description"),
        source: "Euronews",
        publishedAt: attribute(time, "datetime"),
        imageUrl: imageFromTimelineItem(item),
        url,
      };
    })
    .filter((item) => item.title && item.url);
}

export function normalizeNewsResponse(payload) {
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.articles)
      ? payload.articles
      : null;

  if (!items) {
    throw new Error("Le format de réponse de l’API doit être une liste ou contenir un tableau « articles ».");
  }

  return items
    .map((item, index) => {
      const url = articleUrl(text(item?.url));
      const title = text(item?.title);
      const source = typeof item?.source === "string"
        ? text(item.source)
        : text(item?.source?.name);
      return {
        id: text(item?.id) || url || `${title}-${index}`,
        title,
        summary: text(item?.summary) || text(item?.description),
        source,
        publishedAt: text(item?.publishedAt) || text(item?.published_at),
        imageUrl: articleUrl(text(item?.imageUrl) || text(item?.image)),
        url,
      };
    })
    .filter((item) => item.title && item.url);
}

export async function fetchTodayNews(apiUrl, fetchImpl = fetch) {
  if (!apiUrl) return [];

  let response;
  try {
    response = await fetchImpl(apiUrl, {
      headers: {
        Accept: "text/html, application/rss+xml, application/json;q=0.9, */*;q=0.8",
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
    });
  } catch {
    throw new Error("Vérifiez votre connexion Internet et réessayez.");
  }

  if (!response.ok) {
    throw new Error(`Le service d’actualité a répondu avec le code ${response.status}.`);
  }

  let payload;
  try {
    const body = await response.text();
    if (response.headers?.get?.("content-type")?.includes("json") || /^[\s]*[[{]/.test(body)) {
      payload = normalizeNewsResponse(JSON.parse(body));
    } else if (/tc-justin-timeline__item/.test(body) || /<html\b/i.test(body)) {
      payload = normalizeEuronewsTimeline(body);
    } else {
      payload = normalizeEuronewsFeed(body);
    }
  } catch {
    throw new Error("La réponse du service d’actualité est illisible ou dans un format inattendu.");
  }

  return payload;
}
