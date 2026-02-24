import React from 'react';
import TicketChecker from './components/TicketChecker';

export default function App() {
  return (
    <div className="min-h-screen bg-gray-100 p-6">
      <div className="max-w-xl mx-auto bg-white shadow rounded p-6">
        <h1 className="text-2xl font-bold mb-4">Verificador de Ingressos — Cinema</h1>
        <TicketChecker />
      </div>
    </div>
  );
}