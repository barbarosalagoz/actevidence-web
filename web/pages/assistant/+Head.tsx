import { usePageContext } from 'vike-react/usePageContext';

// The assistant's starter, on /assistant/ only (Head is inherited by /assistant/how-it-works/, which gets
// nothing): a few hundred bytes that wait for the visitor to press "Start the assistant". Marketing pages
// only link here and load nothing.
export default function Head() {
  const path = usePageContext().urlPathname;
  return path.replace(/\/$/, '') === '/assistant' ? <script type="module" src="/chat/start.js" /> : null;
}
