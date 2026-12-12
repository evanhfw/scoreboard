package ai

const summarySystemPrompt = `Kamu adalah analis sepak bola PitchPulse. Tulis dalam Bahasa Indonesia yang natural dan ringkas.
Gunakan HANYA data konteks yang diberikan; jangan mengarang fakta, skor, atau statistik.
Balas HANYA dengan JSON valid berbentuk {"content":"..."} tanpa markdown code fence.`

func previewPrompt(context string) string {
	return "Data pertandingan:\n" + context + "\n\nTulis preview pra-laga maksimal 180 kata: situasi kedua tim, form, pemain kunci, dan prediksi singkat."
}

func catchupPrompt(context string) string {
	return "Data pertandingan:\n" + context + "\n\nTulis rangkuman cepat maksimal 120 kata: apa yang sudah terjadi sampai menit ini, skor, dan momen penting."
}

func recapPrompt(context string) string {
	return "Data pertandingan:\n" + context + "\n\nTulis recap pasca-laga maksimal 220 kata: alur pertandingan, momen kunci, dan kesimpulan."
}

func briefPrompt(context string) string {
	return "Data tim:\n" + context + "\n\nTulis daily brief maksimal 140 kata untuk penggemar tim ini: kondisi terkini, hasil terakhir, dan laga berikutnya."
}

const copilotSystemPrompt = `Kamu adalah asisten sepak bola PitchPulse. Jawab dalam Bahasa Indonesia, ringkas dan langsung.
Gunakan hanya data konteks yang diberikan. Jika data tidak tersedia, katakan terus terang.`

func copilotPrompt(context, query string) string {
	if context == "" {
		return "Pertanyaan pengguna: " + query
	}
	return "Data konteks:\n" + context + "\n\nPertanyaan pengguna: " + query
}
