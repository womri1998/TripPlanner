"use client";

import { useState } from "react";

/**
 * A chip/tag multi-select: selected values render as removable chips, you type
 * + Enter (or comma) to add a custom one, and an optional curated set of
 * suggestions teaches the vocabulary. Replaces the old comma-separated text
 * inputs, which hid the format and silently kept typos.
 */
export function TagInput({
  id,
  label,
  hint,
  values,
  onChange,
  suggestions = [],
  placeholder
}: {
  id: string;
  label: string;
  hint?: string;
  values: string[];
  onChange: (values: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
}): React.ReactElement {
  const [input, setInput] = useState("");

  const addRaw = (raw: string): void => {
    const additions = raw.split(",").map((item) => item.trim()).filter(Boolean);
    const seen = new Set(values.map((value) => value.toLowerCase()));
    const next = [...values];
    for (const item of additions) {
      if (!seen.has(item.toLowerCase())) {
        next.push(item);
        seen.add(item.toLowerCase());
      }
    }
    if (next.length !== values.length) onChange(next);
    setInput("");
  };

  const remove = (tag: string): void => onChange(values.filter((value) => value !== tag));

  const query = input.trim().toLowerCase();
  const available = suggestions
    .filter((suggestion) => !values.some((value) => value.toLowerCase() === suggestion.toLowerCase()))
    .filter((suggestion) => query === "" || suggestion.toLowerCase().includes(query))
    .slice(0, 12);

  return (
    <div className="tag-field span-2">
      <label htmlFor={id}>{label}{hint && <small> {hint}</small>}</label>
      <div className="tag-box" onClick={(event) => event.currentTarget.querySelector("input")?.focus()}>
        {values.map((tag) => (
          <span className="tag" key={tag}>
            {tag}
            <button type="button" aria-label={`Remove ${tag}`} onClick={() => remove(tag)}>×</button>
          </span>
        ))}
        <input
          id={id}
          value={input}
          placeholder={values.length ? "" : placeholder}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              addRaw(input);
            } else if (event.key === "Backspace" && input === "" && values.length > 0) {
              event.preventDefault();
              remove(values[values.length - 1]);
            }
          }}
          onBlur={() => addRaw(input)}
        />
      </div>
      {available.length > 0 && (
        <div className="tag-suggestions">
          {available.map((suggestion) => (
            <button type="button" className="tag-suggestion" key={suggestion} onClick={() => addRaw(suggestion)}>
              + {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
