import React from 'react';
import { MOBILE_SCREENS_18 } from './src/screens';

export default function App() {
  return React.createElement(
    'main',
    { style: { padding: 20, backgroundColor: '#060b18', color: '#f8fafc' } },
    React.createElement('h1', null, 'AI Employees Platform — Mobile (Source Ready)'),
    React.createElement('p', null, `${MOBILE_SCREENS_18.length} ecrãs declarados · Build nativo Android/iOS e publicação em lojas pendentes.`)
  );
}
