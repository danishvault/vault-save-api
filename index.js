const https = require('https');
const http = require('http');

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body: data, headers: res.headers }));
    });
    req.on('error', reject);
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

// Extract video URL from Instagram page HTML
function extractFromHTML(html) {
  const patterns = [
    /"video_url":"([^"]+)"/,
    /contentUrl":"([^"]+\.mp4[^"]*)"/,
    /"playbackUrl":"([^"]+)"/,
    /og:video" content="([^"]+)"/,
    /<meta property="og:video" content="([^"]+)"/,
    /"src":"(https:\/\/[^"]*\.mp4[^"]*)"/,
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m) {
      return m[1].replace(/\\u0026/g, '&').replace(/\\/g, '');
    }
  }
  return null;
}

function extractImageFromHTML(html) {
  const patterns = [
    /og:image" content="([^"]+)"/,
    /<meta property="og:image" content="([^"]+)"/,
    /"display_url":"([^"]+)"/,
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m) {
      return m[1].replace(/\\u0026/g, '&').replace(/\\/g, '');
    }
  }
  return null;
}

module.exports = async (req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ error: 'url parameter required' });
  }

  if (!url.includes('instagram.com')) {
    return res.status(400).json({ error: 'Invalid Instagram URL' });
  }

  try {
    // Clean the URL
    let cleanUrl = url.split('?')[0];
    if (!cleanUrl.endsWith('/')) cleanUrl += '/';

    // Fetch Instagram page
    const result = await fetchUrl(cleanUrl);

    if (result.status !== 200) {
      throw new Error(`Instagram returned ${result.status}`);
    }

    const html = result.body;

    // Try to find video
    const videoUrl = extractFromHTML(html);
    if (videoUrl && videoUrl.startsWith('http')) {
      return res.status(200).json({
        url: videoUrl,
        type: 'video',
        source: 'html-extract'
      });
    }

    // Try image fallback
    const imageUrl = extractImageFromHTML(html);
    if (imageUrl && imageUrl.startsWith('http')) {
      return res.status(200).json({
        url: imageUrl,
        type: 'image',
        source: 'html-extract'
      });
    }

    return res.status(404).json({ error: 'No media found. Post may be private.' });

  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
