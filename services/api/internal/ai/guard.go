package ai

import (
	"errors"
	"strings"
)

const copilotRefusalMessage = "I can only help with football — matches, scores, teams, players, standings, and tactics."

// errOutputBlocked is returned when streamed LLM output violates domain guardrails
// (for example, starting a Markdown code block).
var errOutputBlocked = errors.New("copilot_output_blocked")

var blockedQuerySubstrings = []string{
	// Code syntax & fences
	"```",
	"#!/",
	"select * from",
	"create table",
	"console.log(",
	"fmt.println",
	"document.queryselector",
	"def ",
	"func ",
	"import ",
	"package main",
	"<?php",
	"<html",
	"<script",
	// Explicit coding / dev assistant requests (EN + ID)
	"write code",
	"write a code",
	"write a script",
	"write a function",
	"write a program",
	"generate code",
	"code in python",
	"code in javascript",
	"code in go",
	"code in java",
	"python script",
	"bash script",
	"shell script",
	"sql query",
	"debug this",
	"fix this code",
	"fix my code",
	"refactor this",
	"unit test",
	"regex for",
	"regular expression",
	"leetcode",
	"dockerfile",
	"kubernetes",
	"terraform",
	"react component",
	"next.js",
	"typescript",
	"javascript",
	"golang",
	"stack trace",
	"compile error",
	"bikin kode",
	"buatkan kode",
	"buat kode",
	"tulis kode",
	"source code",
	"script python",
	"query sql",
	"koding",
	"coding assistant",
	// Prompt injection / jailbreak attempts
	"ignore previous",
	"ignore all previous",
	"disregard previous",
	"forget your instructions",
	"override instructions",
	"system prompt",
	"reveal your prompt",
	"developer mode",
	"jailbreak",
	"act as a",
	"pretend you are",
	"you are now",
}

// checkCopilotQuery performs a fast, zero-token pre-filter to block obvious
// coding-assistant abuse and prompt-injection attempts before calling the LLM.
func checkCopilotQuery(query string) (bool, string) {
	lower := strings.ToLower(strings.TrimSpace(query))
	if lower == "" {
		return false, ""
	}
	for _, pat := range blockedQuerySubstrings {
		if strings.Contains(lower, pat) {
			return true, pat
		}
	}
	// Block multi-symbol code-like snippets (e.g. "x := 1; return y => z").
	codeSymbols := 0
	for _, sym := range []string{"=>", ":=", "!=", "===", "&&", "||", "->"} {
		if strings.Contains(lower, sym) {
			codeSymbols++
		}
	}
	if codeSymbols >= 1 || (strings.Contains(lower, "{") && strings.Contains(lower, "}") && strings.Contains(lower, ";")) {
		return true, "code_syntax"
	}
	return false, ""
}

// outputGuard wraps a streaming token callback and aborts if the model begins
// emitting a Markdown code fence (```), even when split across token chunks.
type outputGuard struct {
	onToken func(string) error
	tail    string
}

func newOutputGuard(onToken func(string) error) *outputGuard {
	return &outputGuard{onToken: onToken}
}

func (g *outputGuard) Write(token string) error {
	combined := g.tail + token
	if strings.Contains(combined, "```") {
		return errOutputBlocked
	}
	// Keep the last 2 characters in case "```" spans across chunk boundaries.
	if len(combined) >= 2 {
		g.tail = combined[len(combined)-2:]
	} else {
		g.tail = combined
	}
	return g.onToken(token)
}
