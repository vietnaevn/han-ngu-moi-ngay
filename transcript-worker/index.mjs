const provider = 'https://api.supadata.ai/v1/transcript';
const respond = (body, status = 200) => Response.json(body, { status, headers: {
  'Access-Control-Allow-Origin': 'https://vietnaevn.github.io',
  'Cache-Control': 'no-store'
}});

export default {
  async fetch(request, env) {
    if (request.method !== 'GET') return respond({}, 405);
    const {searchParams, pathname} = new URL(request.url);
    const video = searchParams.get('v');
    const job = searchParams.get('job');
    if (pathname !== '/' || !/^[\w-]{11}$/.test(video || '') ||
        (job && !/^[\w-]{1,100}$/.test(job))) return respond({}, 400);
    if (!env.SUPADATA_API_KEY) return respond({}, 503);
    const address = new URL(job ? provider + '/' + job : provider);
    if (!job) {
      address.search = new URLSearchParams({url: 'https://www.youtube.com/watch?v=' + video,
        lang: 'zh', text: 'false', mode: 'auto'});
    }
    const upstream = await fetch(address, {headers: {'x-api-key': env.SUPADATA_API_KEY}});
    if (!upstream.ok) return respond({}, upstream.status);
    const data = await upstream.json();
    if (data.jobId && !data.content && !data.result && !job) return respond({job: data.jobId}, 202);
    if (['queued','processing','active'].includes(data.status)) return respond({job}, 202);
    const chunks = (data.result || data).content;
    if (!Array.isArray(chunks)) return respond({}, 422);
    const body = chunks.filter(x => typeof x.text === 'string' && Number.isFinite(x.offset))
      .map(x => ({from: x.offset / 1000, to: (x.offset + (x.duration || 0)) / 1000, content: x.text}));
    return respond({body});
  }
};
