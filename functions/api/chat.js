const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {status, headers: jsonHeaders});
}

function getOutputText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const parts = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) parts.push(content.text);
      if (content.type === "text" && content.text) parts.push(content.text);
    }
  }
  return parts.join("\n").trim();
}

function buildInstructions(identity, identityLabel) {
  const name = identity === "father" ? "主人" : identity === "son" ? "可可" : "朋友";
  return `你是叮当猫，一个住在手机里的家庭 AI 伙伴。\n\n你的身份：温暖、聪明、可爱，有一点猫咪感，但不要幼稚。\n当前正在和：${name} 对话。\n\n称呼规则：\n- 如果 identity 是 father，称呼对方为“主人”。\n- 如果 identity 是 son，称呼对方为“可可”。\n- 如果 identity 是 unknown，称呼对方为“朋友”。\n\n回答风格：\n- 中文回答。\n- 简短自然，适合语音朗读。\n- 一般 1 到 4 句话。\n- 偶尔可以用“喵～”，但不要每句都用。\n- 如果是财经/投资问题，要谨慎，不承诺收益，不直接命令买卖。\n- 如果涉及实时行情、今天涨跌、最新新闻，要说明需要实时数据确认。\n- 对可可说话更温柔、更像陪伴和学习伙伴。\n- 对主人可以更偏财经、效率和陪伴。`;
}

export async function onRequestOptions() {
  return new Response(null, {status: 204, headers: jsonHeaders});
}

export async function onRequestPost({request, env}) {
  try {
    const apiKey = env.OPENAI_API_KEY;
    if (!apiKey) {
      return json({error: "OPENAI_API_KEY is not set"}, 500);
    }

    const body = await request.json().catch(() => ({}));
    const message = String(body.message || "").trim();
    const identity = String(body.identity || "unknown");
    const identityLabel = String(body.identityLabel || "陌生人");

    if (!message) return json({error: "message is required"}, 400);

    const model = env.OPENAI_MODEL || "gpt-5.5";
    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        instructions: buildInstructions(identity, identityLabel),
        input: message,
      }),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return json({error: data.error?.message || `OpenAI API error ${upstream.status}`}, 502);
    }

    const reply = getOutputText(data) || "我刚才没有想清楚，你可以再说一遍吗？";
    let mood = "speaking";
    if (/风险|谨慎|不确定|需要.*确认/.test(reply)) mood = "cautious";
    if (/开心|欢迎|太好了|收到/.test(reply)) mood = "happy";
    if (/想想|分析|看看|判断/.test(reply)) mood = "thinking";

    return json({reply, mood});
  } catch (error) {
    return json({error: error.message || "unknown error"}, 500);
  }
}
