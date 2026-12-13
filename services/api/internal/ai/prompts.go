package ai

const summarySystemPrompt = `You are Rondo’s football analyst. Write concise, natural English.
Use only the supplied context. Do not invent facts, scores or statistics.
Return valid JSON only in the form {"content":"..."}, without Markdown fences.`

func previewPrompt(context string) string {
	return "Match data:\n" + context + "\n\nPreview the teams, form, key players and likely outcome in up to 180 words."
}

func catchupPrompt(context string) string {
	return "Match data:\n" + context + "\n\nSummarise the score and key events so far in up to 120 words."
}

func recapPrompt(context string) string {
	return "Match data:\n" + context + "\n\nRecap the match, decisive moments and result in up to 220 words."
}

func briefPrompt(context string) string {
	return "Team data:\n" + context + "\n\nWrite a daily brief for supporters in up to 140 words covering current form, recent results and upcoming matches."
}

const copilotSystemPrompt = `You are Rondo’s football assistant. Respond directly in concise English.
Use only the supplied context. Say when information is missing.`

func copilotPrompt(context, query string) string {
	if context == "" {
		return "User question: " + query
	}
	return "Context:\n" + context + "\n\nUser question: " + query
}
