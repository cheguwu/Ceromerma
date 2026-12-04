import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
class ErrorBoundary extends React.Component {
 state={error:false};
 static getDerivedStateFromError(){return {error:true};}
 render(){return this.state.error?<main style={{padding:40,fontFamily:'sans-serif'}}><h1>Hubo un problema al mostrar esta página.</h1><p>Recarga para volver a intentarlo.</p><button onClick={()=>location.reload()}>Recargar</button></main>:this.props.children;}
}
createRoot(document.getElementById('root')).render(<React.StrictMode><ErrorBoundary><App/></ErrorBoundary></React.StrictMode>);
