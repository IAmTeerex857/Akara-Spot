/* One layout for every email. Tables and inline styles, because that is what email apps understand. */

const C = { page: "#ffffff", soft: "#f6f5f4", card: "#ffffff", line: "#e6e1de", ink: "#1f1a18", ink2: "#5b534f", ink3: "#756c67", accent: "#a63f1f", rust: "#74290f", peach: "#ffd9c4" };
const FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** For subjects and names: one line, no control characters, not endless. */
export const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 120);

export interface Fact { value: string; label: string; note?: string }
export interface Line { name: string; note: string; value: string }
export interface Email {
  subject: string;
  /** The grey text next to the subject in an inbox. */
  preview: string;
  title: string;
  subtitle: string;
  lead: string;
  more?: string;
  button: { label: string; href: string };
  /** Small print right under the button. */
  under?: string;
  section?: { title: string; text?: string; facts?: [Fact, Fact]; lines?: Line[]; after?: string };
  why: string;
}

const p = (text: string, color: string, size = 15, top = 0) => `<p style="margin:${top}px 0 0;font:400 ${size}px/${Math.round(size * 1.6)}px ${FONT};color:${color}">${esc(text)}</p>`;
const fact = (f: Fact, first: boolean) => `<td class="half" width="50%" valign="top" style="padding:20px;${first ? "" : `border-left:1px solid ${C.line};`}">
<p style="margin:0;font:500 ${f.value.length > 14 ? "15px/24px" : "26px/34px"} ${FONT};letter-spacing:-0.02em;color:${C.ink};word-break:break-word">${esc(f.value).replace("@", "<wbr>@")}</p>${p(f.label, C.ink2, 14, 2)}${f.note ? p(f.note, C.ink3, 12, 2) : ""}</td>`;
const line = (l: Line, i: number) => `<tr><td style="padding:12px 0 12px 20px;${i ? `border-top:1px solid ${C.line};` : ""}">
<p style="margin:0;font:500 15px/22px ${FONT};color:${C.ink};word-break:break-word">${esc(l.name)}</p>${p(l.note, C.ink3, 13)}</td>
<td align="right" valign="top" style="padding:12px 20px 12px 12px;white-space:nowrap;font:500 15px/22px ${FONT};color:${C.ink};${i ? `border-top:1px solid ${C.line};` : ""}">${esc(l.value)}</td></tr>`;
const box = (inner: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;background:${C.card};border:1px solid ${C.line};border-radius:16px;border-collapse:separate;box-shadow:0 2px 6px rgba(43,29,24,.06)">${inner}</table>`;

/** `site` is where the pictures live, such as https://akaraspot.xyz */
export function render(e: Email, site: string): { subject: string; html: string; text: string } {
  const img = `${site}/brand/email`;
  const s = e.section;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(e.subject)}</title>
<style>:root{color-scheme:light}a{color:${C.accent}}@media (max-width:480px){.wrap{padding:0!important}.shell{border-radius:0!important;border-left:0!important;border-right:0!important}.pad{padding-left:24px!important;padding-right:24px!important}.h{font-size:25px!important;line-height:32px!important}.half{display:block!important;width:auto!important;border-left:0!important}.half+.half{border-top:1px solid ${C.line}!important}.art{display:none!important}}</style></head>
<body style="margin:0;padding:0;background:${C.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(e.preview)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td class="wrap" align="center" style="padding:32px 12px">
<table role="presentation" class="shell" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.soft};border:1px solid ${C.line};border-radius:24px;border-collapse:separate;overflow:hidden">
<tr><td background="${img}/hero.png" bgcolor="${C.rust}" style="background:${C.rust} url(${img}/hero.png) center top/100% 100% no-repeat;border-radius:23px 23px 0 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td align="center" style="padding:20px 0 0"><img src="${img}/logo.png" width="62" height="56" alt="Akara Spot" style="display:block;border:0;font:500 18px/56px ${FONT};color:#ffffff"></td></tr>
<tr><td class="pad" height="180" valign="top" style="height:180px;padding:40px 56px 0"><h1 class="h" style="margin:0;font:400 28px/36px ${FONT};letter-spacing:-0.03em;color:#ffffff">${esc(e.title)}<br><span style="color:${C.peach}">${esc(e.subtitle)}</span></h1></td></tr>
</table></td></tr>
<tr><td class="pad" style="padding:20px 56px 44px;background:${C.soft}">${p(e.lead, C.ink, 16)}${e.more ? p(e.more, C.ink2, 15, 12) : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr><td bgcolor="${C.accent}" style="border-radius:10px;background:${C.accent} linear-gradient(#b94a26,#9a3a1c)"><a href="${esc(e.button.href)}" style="display:inline-block;padding:12px 18px;font:500 15px/20px ${FONT};color:#ffffff;text-decoration:none;border-radius:10px">${esc(e.button.label)}</a></td></tr></table>${e.under ? p(e.under, C.ink3, 13, 14) : ""}</td></tr>
${s ? `<tr><td class="pad" style="padding:40px 56px 44px;background:${C.soft};border-top:1px solid ${C.line}"><h2 style="margin:0;font:400 20px/28px ${FONT};letter-spacing:-0.02em;color:${C.ink}">${esc(s.title)}</h2>${s.text ? p(s.text, C.ink2, 15, 8) : ""}${s.facts ? box(`<tr>${fact(s.facts[0], true)}${fact(s.facts[1], false)}</tr>`) : ""}${s.lines?.length ? box(s.lines.map(line).join("")) : ""}${s.after ? p(s.after, C.ink3, 13, 14) : ""}</td></tr>` : ""}
<tr><td style="background:#ffffff;border-top:1px solid ${C.line};border-radius:0 0 23px 23px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td class="pad" valign="middle" style="padding:32px 16px 32px 56px"><p style="margin:0;font:500 13px/20px ${FONT};color:${C.ink}">Akara Spot</p>${p(e.why, C.ink3, 12, 4)}</td>
<td class="art" width="240" align="right" valign="bottom" style="font-size:0;line-height:0"><img src="${img}/footer.png" width="240" height="150" alt="" style="display:block;border:0;border-radius:0 0 23px 0"></td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
  const text = [`${e.title} ${e.subtitle}`, e.lead, e.more, `${e.button.label}: ${e.button.href}`, e.under, s && [s.title, s.text, ...(s.facts ?? []).map((f) => `${f.label}: ${f.value}${f.note ? ` (${f.note})` : ""}`), ...(s.lines ?? []).map((l) => `${l.name}: ${l.value} (${l.note})`), s.after].filter(Boolean).join("\n"), `Akara Spot. ${e.why}`].filter(Boolean).join("\n\n");
  return { subject: oneLine(e.subject), html, text };
}
