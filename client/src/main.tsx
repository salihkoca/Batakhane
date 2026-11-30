import { createRoot } from 'react-dom/client';
import { App } from './App';
import { unlockAudio } from './sound';
import './styles.css';

unlockAudio();

createRoot(document.getElementById('root')!).render(<App />);
