import { useState } from 'react';
import { IMPORT_PROMPT } from '../lib/importText';
import { readClipboard } from '../lib/webimage';
import { PageBar } from './ItemPage';
import { importText } from './importNav';
import { Icon } from './Icon';

export function ImportPage() {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();

  const run = (t: string) => {
    setError(undefined);
    try {
      importText(t);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="page import">
      <PageBar title="Paste from Claude" />
      <p className="lead">
        Let Claude fill in the details in the <b>Claude app</b>, which is included in your plan, so no API key or
        API costs. Send it a product link, a screenshot or a photo, then paste its answer here.
      </p>

      <ol className="steps card">
        <li>
          <span className="step">1</span>
          <div>
            <p>
              <b>Copy the instructions</b> and paste them into a Claude chat. Tip: put them in a Claude
              Project&rsquo;s instructions once, then each new chat only needs the link.
            </p>
            <button
              className="btn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(IMPORT_PROMPT);
                  setCopied(true);
                } catch {
                  setError('Could not copy. Select the text below and copy it by hand.');
                }
              }}
            >
              <Icon name={copied ? 'check' : 'clipboard'} /> {copied ? 'Copied' : 'Copy instructions for Claude'}
            </button>
            <details>
              <summary>Show instructions</summary>
              <pre className="prompt">{IMPORT_PROMPT}</pre>
            </details>
          </div>
        </li>
        <li>
          <span className="step">2</span>
          <div>
            <p>
              <b>Send Claude the product link</b> (or several links, a screenshot, or a photo).
            </p>
          </div>
        </li>
        <li>
          <span className="step">3</span>
          <div>
            <p>
              <b>Copy Claude&rsquo;s answer</b>, come back here and tap Paste answer. Then add the photos you
              like on the review screen.
            </p>
            <button
              className="btn primary big"
              onClick={async () => {
                setError(undefined);
                try {
                  const { text: clip } = await readClipboard();
                  if (!clip?.trim()) setError('The clipboard is empty. Copy Claude’s answer first.');
                  else run(clip);
                } catch {
                  setError('Clipboard access was blocked. Paste the answer into the box below instead.');
                }
              }}
            >
              <Icon name="clipboard" /> Paste answer
            </button>
          </div>
        </li>
      </ol>

      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
      >
        <label className="field">
          <span className="field-label">Or paste it here</span>
          <textarea
            className="input mono"
            rows={5}
            placeholder={'{"wardrove": 1, "items": [ … ] }'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button className="btn" disabled={!text.trim()}>
          Import
        </button>
      </form>

      {error && (
        <div className="banner error" role="status">
          <Icon name="alert" /> {error}
        </div>
      )}
    </div>
  );
}
