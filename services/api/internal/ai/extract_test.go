package ai

import "testing"

func TestExtractContent(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{
			name: "plain text",
			in:   "Persija bermain agresif malam ini.",
			want: "Persija bermain agresif malam ini.",
		},
		{
			name: "json fence",
			in:   "```json\n{\"content\":\"Ringkasan laga.\"}\n```",
			want: "Ringkasan laga.",
		},
		{
			name: "bare fence",
			in:   "```\n{\"content\":\"Tanpa label.\"}\n```",
			want: "Tanpa label.",
		},
		{
			name: "object inside prose",
			in:   "Ini hasilnya: {\"content\":\"Teks dengan } kurung kurawal.\"} selesai.",
			want: "Teks dengan } kurung kurawal.",
		},
		{
			name: "summary key fallback",
			in:   `{"summary":"Lewat kunci summary."}`,
			want: "Lewat kunci summary.",
		},
		{
			name: "case insensitive key",
			in:   `{"Content":"Huruf besar."}`,
			want: "Huruf besar.",
		},
		{
			name: "malformed json falls back",
			in:   `{"content": broken`,
			want: `{"content": broken`,
		},
		{
			name: "quoted json string",
			in:   `"Hanya string JSON."`,
			want: "Hanya string JSON.",
		},
		{
			name: "object without known key",
			in:   `{"foo":"bar"}`,
			want: `{"foo":"bar"}`,
		},
		{
			name: "escaped quotes",
			in:   `{"content":"Dia berkata \"gol\" lalu diam."}`,
			want: `Dia berkata "gol" lalu diam.`,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := extractContent(tc.in); got != tc.want {
				t.Fatalf("extractContent(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func TestMinuteBucket(t *testing.T) {
	cases := map[string]int{
		"":    0,
		"7'":  0,
		"19'": 10,
		"67'": 60,
		"HT":  45,
		"FT":  90,
		"90'": 90,
	}
	for minute, want := range cases {
		if got := minuteBucket(minute); got != want {
			t.Fatalf("minuteBucket(%q) = %d, want %d", minute, got, want)
		}
	}
}
