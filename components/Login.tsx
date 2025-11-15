import React, { useState, FormEvent } from 'react';
import type { User } from '../types';

interface LoginProps {
  users: User[];
  onLogin: (email: string) => void;
  onRegister: (newUser: User) => void;
}

const Login: React.FC<LoginProps> = ({ users, onLogin, onRegister }) => {
  const [isLoginView, setIsLoginView] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!email || !password) {
      setError('Email and password are required.');
      return;
    }

    if (isLoginView) {
      const user = users.find(u => u.email === email);
      if (user && user.password === password) {
        onLogin(email);
      } else {
        setError('Invalid email or password.');
      }
    } else {
      const userExists = users.some(u => u.email === email);
      if (userExists) {
        setError('An account with this email already exists.');
      } else {
        const newUser: User = {
          email,
          password,
          history: [],
          coachHistory: [
            {
              role: 'model',
              text: 'Hí lu bạn iu! ✨ Tui là AI Daily, bạn thân skincare của bồ nè. Hôm nay da dẻ thế nào, kể tui nghe với! 💖'
            }
          ],
        };
        onRegister(newUser);
      }
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center items-center p-4">
      <div className="max-w-md w-full">
        <div className="flex items-center justify-center space-x-4 mb-8">
            <div className="bg-gradient-to-br from-brand-cyan-500 to-brand-cyan-600 p-3 rounded-2xl shadow-lg">
               <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h1 className="text-4xl font-bold text-gray-800">
              DermaCheck <span className="font-light text-brand-cyan-600">AI</span>
            </h1>
        </div>
        
        <div className="bg-white p-8 rounded-2xl shadow-xl">
          <div className="mb-6">
            <div className="flex border-b border-gray-200">
              <button
                onClick={() => { setIsLoginView(true); setError(null); }}
                className={`w-1/2 py-3 font-semibold text-center transition-colors ${isLoginView ? 'text-brand-cyan-600 border-b-2 border-brand-cyan-600' : 'text-gray-500 hover:text-gray-700'}`}
              >
                Login
              </button>
              <button
                onClick={() => { setIsLoginView(false); setError(null); }}
                className={`w-1/2 py-3 font-semibold text-center transition-colors ${!isLoginView ? 'text-brand-cyan-600 border-b-2 border-brand-cyan-600' : 'text-gray-500 hover:text-gray-700'}`}
              >
                Register
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-brand-cyan-500 focus:border-brand-cyan-500 sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="password"  className="block text-sm font-medium text-gray-700">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-brand-cyan-500 focus:border-brand-cyan-500 sm:text-sm"
              />
            </div>

            {error && <p className="text-sm text-red-600 bg-red-50 p-3 rounded-md">{error}</p>}

            <div>
              <button
                type="submit"
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-brand-cyan-600 hover:bg-brand-cyan-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-cyan-500"
              >
                {isLoginView ? 'Sign in' : 'Create account'}
              </button>
            </div>
          </form>
        </div>
         <footer className="text-center py-6 text-xs text-gray-500">
            DermaCheck AI does not replace professional medical advice. Always consult a dermatologist.
          </footer>
      </div>
    </div>
  );
};

export default Login;