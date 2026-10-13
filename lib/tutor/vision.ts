export async function transcribeMathImage(base64Image: string, mimeType: string): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('Live AI is not configured. Configure OPENAI_API_KEY on the local server.');

  const instructions = `You are a precision mathematical OCR assistant.
Transcribe the math problem in this image into clear text and standard inline notation initially.
- If there are printed instructions (e.g., "Solve for x", "Find the derivative"), include them verbatim.
- For equations, write them in plain text or standard math notation (e.g., "2x + 3 = 11" or "x^2 - 4x + 4 = 0").
- If multiple problems are present, transcribe only the first or most prominent one.
- Output ONLY the transcription. Do not solve the problem or add commentary.`;

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-6-luna',
      store: false,
      instructions,
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: 'Transcribe the mathematical problem in this image.',
            },
            {
              type: 'input_image',
              image_url: `data:${mimeType};base64,${base64Image}`,
            },
          ],
        },
      ],
      max_output_tokens: 1000,
    }),
  });

  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; type?: string; message?: string };
    };
    if (
      error.error?.type === 'insufficient_quota' ||
      ['insufficient_quota', 'credit_balance_exhausted'].includes(error.error?.code ?? '')
    ) {
      throw new Error(
        'The OpenAI account has no available API credits. Add credits in API billing, then try again.'
      );
    }
    throw new Error(
      error.error?.message ||
        (response.status === 429
          ? 'The AI service is temporarily rate limited. Please try again later.'
          : 'Failed to transcribe image. Please try again.')
    );
  }

  const data = (await response.json()) as {
    status: string;
    output?: { content?: { type: string; text?: string }[] }[];
  };

  if (data.status === 'incomplete') {
    throw new Error('The transcription was cut short. Please try again.');
  }

  const output = data.output
    ?.flatMap((item) => item.content ?? [])
    .filter((item) => item.type === 'output_text')
    .map((item) => item.text ?? '')
    .join('');

  return output?.trim() || '';
}