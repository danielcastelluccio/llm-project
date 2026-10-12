import type {Metadata} from 'next';
import 'katex/dist/katex.min.css';
import './globals.css';
export const metadata:Metadata={title:'Math Tutor · Problem Studio',description:'Understand mathematics with clear explanations and follow-up questions.',icons:{icon:'/favicon.svg'}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
