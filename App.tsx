import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Header from './components/Header';
import DermaScanTab from './components/DermaScanTab';
import DermaCoachTab from './components/DermaCoachTab';
import DermaIngredientTab from './components/DermaIngredientTab';
import DermaKnowledgeTab from './components/DermaKnowledgeTab';
import DermaRoutineTab from './components/DermaRoutineTab';
import AdvancedAILabTab from './components/AdvancedAILabTab';
import Login from './components/Login';
import type { HistoryEntry, Tab, AnalysisResult, User, ChatMessage } from './types';

const TabButton: React.FC<{
  label: string;
  icon: React.ReactElement;
  isActive: boolean;
  onClick: () => void;
}> = ({ label, icon, isActive, onClick }) => (
  <button
    onClick={onClick}
    className={`flex items-center space-x-2 whitespace-nowrap py-3 px-4 rounded-t-lg font-semibold text-sm transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-brand-cyan-300 ${
      isActive
        ? 'bg-white text-brand-cyan-700 shadow-sm'
        : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'
    }`}
    aria-current={isActive ? 'page' : undefined}
  >
    {icon}
    <span className="hidden sm:inline">{label}</span>
  </button>
);

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('dermascan');
  const [users, setUsers] = useState<User[]>([]);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);

  const [currentAnalysisResult, setCurrentAnalysisResult] = useState<AnalysisResult | null>(null);

  const currentUser = useMemo(() => users.find(u => u.email === currentUserEmail), [users, currentUserEmail]);
  const history = useMemo(() => currentUser?.history || [], [currentUser]);

  useEffect(() => {
    try {
      const storedUsers = localStorage.getItem('dermaUsers');
      if (storedUsers) {
        setUsers(JSON.parse(storedUsers));
      }
      const storedUserEmail = localStorage.getItem('currentUserEmail');
      if (storedUserEmail) {
        setCurrentUserEmail(storedUserEmail);
      }
    } catch (error) {
      console.error("Failed to load data from localStorage", error);
    }
  }, []);

  const updateUserInStorage = (updatedUsers: User[]) => {
    setUsers(updatedUsers);
    localStorage.setItem('dermaUsers', JSON.stringify(updatedUsers));
  }

  const addAnalysisToHistory = useCallback((entry: HistoryEntry) => {
    if (!currentUserEmail) return;
    const updatedUsers = users.map(user => 
      user.email === currentUserEmail 
        ? { ...user, history: [entry, ...user.history] }
        : user
    );
    updateUserInStorage(updatedUsers);
  }, [users, currentUserEmail]);

  const updateHistoryEntry = useCallback((updatedEntry: HistoryEntry) => {
    if (!currentUserEmail) return;
    const updatedUsers = users.map(user => {
      if (user.email === currentUserEmail) {
        const newHistory = user.history.map(entry => 
          entry.id === updatedEntry.id ? updatedEntry : entry
        );
        return { ...user, history: newHistory };
      }
      return user;
    });
    updateUserInStorage(updatedUsers);
  }, [users, currentUserEmail]);


  const updateCoachHistory = useCallback((newHistory: ChatMessage[]) => {
    if (!currentUserEmail) return;
    const updatedUsers = users.map(user => 
      user.email === currentUserEmail 
        ? { ...user, coachHistory: newHistory }
        : user
    );
    updateUserInStorage(updatedUsers);
  }, [users, currentUserEmail]);

  const handleLogin = (email: string) => {
    setCurrentUserEmail(email);
    localStorage.setItem('currentUserEmail', email);
  };

  const handleRegister = (newUser: User) => {
    const updatedUsers = [...users, newUser];
    updateUserInStorage(updatedUsers);
    handleLogin(newUser.email);
  };

  const handleLogout = () => {
    setCurrentUserEmail(null);
    localStorage.removeItem('currentUserEmail');
    setActiveTab('dermascan'); // Reset to default tab on logout
  };

  const handleViewRoutine = (result: AnalysisResult) => {
    setCurrentAnalysisResult(result);
    setActiveTab('dermaroutine');
  };
  
  const handleNewAnalysisRequest = () => {
      setCurrentAnalysisResult(null);
      setActiveTab('dermascan');
  }

  if (!currentUserEmail || !currentUser) {
    return <Login users={users} onLogin={handleLogin} onRegister={handleRegister} />;
  }

  const renderTabContent = () => {
    switch (activeTab) {
      case 'dermascan':
        return <DermaScanTab userEmail={currentUser.email} history={history} onAnalysisComplete={addAnalysisToHistory} onViewRoutine={handleViewRoutine} onUpdateHistoryEntry={updateHistoryEntry} />;
      case 'dermacoach':
        return <DermaCoachTab 
          analysisResult={currentAnalysisResult} 
          onNewAnalysisRequest={handleNewAnalysisRequest} 
          coachHistory={currentUser.coachHistory}
          onHistoryUpdate={updateCoachHistory}
        />;
      case 'dermaroutine':
        return <DermaRoutineTab analysisResult={currentAnalysisResult} onNewAnalysisRequest={handleNewAnalysisRequest} />;
      case 'dermaingredient':
        return <DermaIngredientTab history={history} />;
      case 'derma_knowledge':
        return <DermaKnowledgeTab />;
      case 'aiskinlab':
        return <AdvancedAILabTab history={history} />;
      default:
        return <DermaScanTab userEmail={currentUser.email} history={history} onAnalysisComplete={addAnalysisToHistory} onViewRoutine={handleViewRoutine} onUpdateHistoryEntry={updateHistoryEntry} />;
    }
  };
  
  const TABS: { id: Tab; label: string; icon: React.ReactElement }[] = [
      { id: 'dermascan', label: 'DermaScan AI', icon: <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" /></svg> },
      { id: 'aiskinlab', label: 'Advanced AI Lab', icon: <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M7 2a.5.5 0 01.5.5V3h5V2.5a.5.5 0 011 0V3h.5A1.5 1.5 0 0115.5 4.5v1.586a2 2 0 01-.586 1.414l-4.414 4.414V16.5a.5.5 0 01-1 0v-4.586l-4.414-4.414A2 2 0 014.5 6.086V4.5A1.5 1.5 0 016 3h.5V2.5a.5.5 0 01.5-.5zM5 6.086a1 1 0 01.293-.707L6 4.672V4.5a.5.5 0 01.5-.5h7a.5.5 0 01.5.5v.172l.707.707A1 1 0 0115 6.086v1.414l-1.121 1.121a1 1 0 01-1.414 0L10 6.121l-2.464 2.464a1 1 0 01-1.414 0L5 7.5V6.086z" clipRule="evenodd" /></svg> },
      { id: 'dermacoach', label: 'AI Skincare Coach', icon: <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
        <path d="M10 2.5a.75.75 0 01.75.75v.5a.75.75 0 01-1.5 0v-.5A.75.75 0 0110 2.5zM7.756 4.344a.75.75 0 011.06 0l.354.353a.75.75 0 01-1.06 1.06l-.354-.353a.75.75 0 010-1.06zM4.344 7.756a.75.75 0 010 1.06l-.354.353a.75.75 0 11-1.06-1.06l.354-.353a.75.75 0 011.06 0zM10 8a2 2 0 100 4 2 2 0 000-4z"/>
        <path fillRule="evenodd" d="M1.5 5.5a3 3 0 013-3h11a3 3 0 013 3v6a3 3 0 01-3 3H8.661a1.5 1.5 0 00-.943.344L4.5 17.553V14.5a1.5 1.5 0 00-1.5-1.5h-1.5a3 3 0 01-3-3v-6zM5 5.5a1.5 1.5 0 00-1.5 1.5v6a1.5 1.5 0 001.5 1.5h1.5a3 3 0 013 3V18l2.943-2.523a3 3 0 011.882-.677H15.5A1.5 1.5 0 0017 13V7a1.5 1.5 0 00-1.5-1.5h-11z" clipRule="evenodd" />
      </svg> },
      { id: 'dermaroutine', label: 'AI Routine', icon: <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" /><path fillRule="evenodd" d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z" clipRule="evenodd" /></svg> },
      { id: 'dermaingredient', label: 'Ingredient AI', icon: <span className="text-lg">🧪</span> },
      { id: 'derma_knowledge', label: 'Tra cứu Y khoa', icon: <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M9 4.804A7.968 7.968 0 005.5 4c-1.255 0-2.443.29-3.5.804v10A7.969 7.969 0 015.5 16c1.255 0 2.443-.29 3.5-.804V4.804zM14.5 4c-1.255 0-2.443.29-3.5.804v10A7.969 7.969 0 0114.5 16c1.255 0 2.443-.29 3.5-.804v-10A7.968 7.968 0 0014.5 4z" /></svg> },
  ];

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 font-sans">
      <Header userEmail={currentUser.email} onLogout={handleLogout} />
      <main className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto">
        <div className="bg-gray-100/50 rounded-2xl p-1.5 sm:p-2">
            <nav className="flex space-x-1 sm:space-x-2 overflow-x-auto" aria-label="Tabs">
                {TABS.map(tab => (
                    <TabButton
                        key={tab.id}
                        label={tab.label}
                        icon={tab.icon}
                        isActive={activeTab === tab.id}
                        onClick={() => setActiveTab(tab.id)}
                    />
                ))}
            </nav>
        </div>
        <div className="mt-4 bg-white rounded-2xl shadow-lg p-4 sm:p-6 lg:p-8">
          {renderTabContent()}
        </div>
      </main>
      <footer className="text-center py-6 text-xs text-gray-500">
        DermaCheck AI does not replace professional medical advice. Always consult a dermatologist.
      </footer>
    </div>
  );
};

export default App;