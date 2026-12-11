import { type ReactNode, useState } from "react";

export const GITHUB = "https://github.com/ninadvyas/effect-scan";
export const X = "https://x.com/makerhouse_";
export const EMAIL = "effectscan@makerhouse.in";

export function Copy({
	text,
	label = "copy",
}: {
	text: string;
	label?: string;
}) {
	const [done, setDone] = useState(false);
	return (
		<button
			type="button"
			className="copy"
			onClick={() => {
				navigator.clipboard?.writeText(text).then(() => {
					setDone(true);
					setTimeout(() => setDone(false), 1200);
				});
			}}
		>
			{done ? "copied" : label}
		</button>
	);
}

export function Window({
	url,
	children,
}: {
	url: string;
	children: ReactNode;
}) {
	return (
		<div className="window">
			<div className="chrome">
				<i />
				<i />
				<i />
				<span>{url}</span>
			</div>
			{children}
		</div>
	);
}

export function Nav() {
	return (
		<header className="nav">
			<a className="brand" href="/">
				<span className="mark" aria-hidden /> effect-scan
			</a>
			<nav>
				<a href="/docs/">Docs</a>
				<a href={GITHUB}>GitHub</a>
				<a href={X}>X</a>
			</nav>
		</header>
	);
}

export function Footer() {
	return (
		<footer>
			<div className="wrap">
				<div className="foot">
					<div>
						<a className="brand" href="/">
							<span className="mark" aria-hidden /> effect-scan
						</a>
						<p>See why every React effect runs, and what it fetched.</p>
					</div>
					<div>
						<h4>Project</h4>
						<ul>
							<li>
								<a href="/docs/">Docs</a>
							</li>
							<li>
								<a href="/docs/#rules">Rules</a>
							</li>
							<li>
								<a href={GITHUB}>GitHub</a>
							</li>
							<li>
								<a href="https://www.npmjs.com/package/effect-scan">npm</a>
							</li>
						</ul>
					</div>
					<div>
						<h4>Contact</h4>
						<ul>
							<li>
								<a href={`mailto:${EMAIL}`}>{EMAIL}</a>
							</li>
							<li>
								<a href={X}>X @makerhouse_</a>
							</li>
							<li>
								<a href="https://makerhouse.in">makerhouse.in</a>
							</li>
						</ul>
					</div>
				</div>
				<div className="legal">
					<span>
						Made by <a href="https://makerhouse.in">Maker House</a>
					</span>
					<span>MIT license · © 2026</span>
				</div>
			</div>
			<div className="giant" aria-hidden>
				effect-scan
			</div>
		</footer>
	);
}
