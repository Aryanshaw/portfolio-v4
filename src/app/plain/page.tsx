import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LETTER, LINKS, STOPS } from "@/content";
import { LICENCE, MUSIC, NOISES, type Credit } from "@/music";

export const metadata: Metadata = { title: "Aryan Shaw, the plain version", description: "Projects, work, writing, drawings and contact details for Aryan Shaw, a full-stack and AI engineer in Bengaluru." };

const Heard = ({ of }: { of: Credit[] }) => <ul>{of.map(([where, title, by, licence, page]) => <li key={title}><a href={page}>{title}</a>, {by} ({LICENCE[licence] ? <a href={LICENCE[licence]}>{licence}</a> : licence})<small>{where}</small></li>)}</ul>;

export default function Plain() {
  return (
    <main className="plain">
      <p><Link href="/">Back to the sea</Link></p>
      <h1 className="mt-8">Aryan Shaw</h1>
      <p className="top">AI engineer in Bengaluru who designs what he builds. Systems that remember, reason and keep to the rules.</p>
      <p className="row"><a href={`mailto:${LINKS.email}`}>{LINKS.email}</a><a href={LINKS.resume}>Résumé</a><a href={LINKS.github}>GitHub</a><a href={LINKS.linkedin}>LinkedIn</a><a href={LINKS.x}>X</a><a href={LINKS.medium}>Medium</a></p>
      <section><h2>About</h2><p>{LETTER.to}</p>{LETTER.body.map((p) => <p key={p} className="part">{p}</p>)}<p className="part">{LETTER.sign} {LETTER.name}</p></section>
      {STOPS.filter((s) => s.id !== "harbour").map((s) => (
        <section key={s.id}>
          <h2>{s.label}</h2>
          {s.id === "graves" ? <ul className="art">{s.items.map((it, i) => <li key={i}><Image src={`/d/${i}.webp`} alt={i === 1 ? "A portrait hand-painted on the back of a denim jacket" : `Graphite portrait, ${i + 1} of 8`} width={500} height={700} sizes="180px" /></li>)}</ul>
            : <ul>{s.items.map((it) => <li key={it.title}>
              <strong>{it.href && s.id !== "fort" ? <a href={it.href}>{it.title}</a> : it.title}</strong>{it.when && <small>{it.when}</small>}{it.line && <p>{it.line}</p>}
              {it.log?.map((l) => <div key={l.head} className="part"><h3>{l.head}</h3>{l.body.map((p) => <p key={p}>{p}</p>)}</div>)}{it.stack && <p className="part">Built with {it.stack}.</p>}{it.href2 && <p><a href={it.href2}>{it.cta2}</a></p>}
            </li>)}</ul>}
        </section>
      ))}
      <section><h2>Music</h2><p>Heard on the sea when the sound is on. Cut to length and levelled for this site.</p><Heard of={MUSIC} /><h3 className="mt-8">Recorded noises</h3><Heard of={NOISES} /></section>
    </main>
  );
}
