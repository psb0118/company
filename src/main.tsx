import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('#root element is missing');

ReactDOM.createRoot(rootElement).render(<App />);
