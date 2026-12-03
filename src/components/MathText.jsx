import React, { useMemo } from 'react';
import katex from 'katex';

/**
 * Chuẩn hóa biểu thức LaTeX trước khi render KaTeX:
 * - Chống dính chữ tiếng Việt & đơn vị đo lường bên trong công thức
 * - Tự động ngắt các chuỗi biến đổi dài có nhiều dấu '=' hoặc '≈' thành các dòng riêng
 */
function normalizeLatexContent(rawTex) {
  let tex = String(rawTex || '').trim();
  // Bảo vệ từ tiếng Việt phổ biến nếu AI lỡ đặt trong $...$
  const vnWords = ['và', 'hoặc', 'tại', 'với', 'nên', 'vì', 'do', 'hay', 'của', 'cm', 'mm', 'dm', 'm', 'độ'];
  vnWords.forEach((w) => {
    const reg = new RegExp(`(^|[^a-zA-Z\\])(${w})(?=[^a-zA-Z]|$)`, 'g');
    tex = tex.replace(reg, (_, prefix, word) => `${prefix}\text{ ${word} }`);
  });
  return tex;
}

function splitLongLineIntoSubLines(rawLine) {
  const str = String(rawLine || '').trim();
  if (!str) return [];

  // Tách các dòng có xuống dòng tường minh trước
  const explicitLines = str.split(/?
/).map((s) => s.trim()).filter(Boolean);
  const result = [];

  for (const line of explicitLines) {
    // Nếu có lời dẫn tiếng Việt phía trước và công thức LaTeX dài phía sau (VD: "Diện tích hình vành khuyên là: $S = ...$")
    const colonMathMatch = line.match(/^([^$]{14,}?:)\s*(\$[^$]+\$.*)$/);
    if (colonMathMatch && colonMathMatch[2].length > 36) {
      result.push({ text: colonMathMatch[1].trim(), isEqLine: false });
      result.push({ text: colonMathMatch[2].trim(), isEqLine: true });
      continue;
    }

    // Nếu một biểu thức toán học duy nhất chứa >= 3 dấu '=' hoặc 'pprox' (chuỗi biến đổi dài), tách từng bước xuống dòng
    const singleMathMatch = line.match(/^\$([^$]+)\$$/);
    if (singleMathMatch) {
      const inner = singleMathMatch[1];
      const eqTokens = inner.match(/(=|\approx)/g);
      if (eqTokens && eqTokens.length >= 3 && inner.length > 44) {
        const parts = inner.split(/\s*(=|\approx)\s*/);
        // parts = [lhs, op1, rhs1, op2, rhs2, ...]
        if (parts.length >= 5) {
          result.push({ text: `$${parts[0].trim()} ${parts[1]} ${parts[2].trim()}$`, isEqLine: true });
          for (let i = 3; i < parts.length; i += 2) {
            const op = parts[i];
            const rhs = (parts[i + 1] || '').trim();
            if (rhs) {
              result.push({ text: `$${op} ${rhs}$`, isEqLine: true });
            }
          }
          continue;
        }
      }
    }

    const hasMath = line.includes('$');
    result.push({ text: line, isEqLine: hasMath && line.startsWith('$') });
  }

  return result;
}

function renderMixedInline(text) {
  const segments = String(text || '').split(/(\$[^$]+\$)/g);
  return segments.map((seg, idx) => {
    if (!seg) return null;
    if (seg.startsWith('$') && seg.endsWith('$') && seg.length >= 2) {
      const rawTex = seg.slice(1, -1);
      const cleanedTex = normalizeLatexContent(rawTex);
      try {
        const html = katex.renderToString(cleanedTex, {
          throwOnError: false,
          displayMode: false,
          strict: false
        });
        return (
          <span
            key={idx}
            className="math-atomic mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } catch {
        return (
          <code key={idx} className="text-amber-300 font-mono text-xs">
            {rawTex}
          </code>
        );
      }
    }
    return <span key={idx}>{seg}</span>;
  });
}

export default function MathText({ text, className = '' }) {
  const subLines = useMemo(() => splitLongLineIntoSubLines(text), [text]);

  if (subLines.length === 0) return null;

  return (
    <div className={`math-text-block space-y-1 ${className}`}>
      {subLines.map((item, idx) => (
        <div
          key={idx}
          className={
            item.isEqLine
              ? 'math-eq-line pl-1 leading-relaxed break-words'
              : 'leading-relaxed break-words'
          }
        >
          {renderMixedInline(item.text)}
        </div>
      ))}
    </div>
  );
}
