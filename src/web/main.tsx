import { render } from 'react-dom';
import { App } from '../dashboard/App';
import css from '../dashboard/styles.css?raw';

// The dashboard website's entry (built by webpack.web.config.js into dist-web/, served at /dashboard/).
const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

render(<App />, document.getElementById('root'));
