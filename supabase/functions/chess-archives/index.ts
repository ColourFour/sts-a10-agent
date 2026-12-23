// Public Chess.com archive reads for the static trainer. No database,
// credentials, arbitrary URLs, forwarded client headers or redirects.
const origin = "https://colourfour.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  "Vary": "Origin",
};

function failure(status: number) {
  return new Response(JSON.stringify({ status }), { status, headers });
}

Deno.serve(async (req: Request) => {
  if (req.headers.get("origin") !== origin) return failure(403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "GET") return failure(405);
  const params = new URL(req.url).searchParams;
  const player = params.get("player")?.toLowerCase() ?? "";
  const period = params.get("period") ?? "";
  if (!/^[a-z0-9_-]{1,64}$/.test(player) ||
      !/^(archives|20\d{2}\/(0[1-9]|1[0-2]))$/.test(period)) return failure(400);

  try {
    const result = await fetch("https://api.chess.com/pub/player/" + player + "/games/" + period, {
      headers: {
        "User-Agent": "ColourFour Chess Trainer (https://github.com/ColourFour/sts-a10-agent)",
        "Accept": "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(18000),
    });
    if (!result.ok) {
      await result.body?.cancel();
      return failure([403, 404, 429].includes(result.status) ? result.status : 502);
    }
    if (!result.headers.get("content-type")?.includes("application/json")) {
      await result.body?.cancel();
      return failure(502);
    }
    return new Response(result.body, { headers });
  } catch {
    return failure(502);
  }
});
