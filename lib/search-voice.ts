// Minimal Web Speech API types: the browser handles capture and transcription.
export type VoiceRecognition={
 lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;
 onresult:((event:{resultIndex:number;results:ArrayLike<{isFinal:boolean;[index:number]:{transcript:string}|undefined}>})=>void)|null;
 onerror:((event:{error:string})=>void)|null;
 onend:(()=>void)|null;
 start:()=>void;stop:()=>void;abort:()=>void;
};
type RecognitionConstructor=new()=>VoiceRecognition;
export function getSpeechRecognition(scope:unknown):RecognitionConstructor|undefined{
 const browser=scope as {SpeechRecognition?:RecognitionConstructor;webkitSpeechRecognition?:RecognitionConstructor}|null;
 const candidate=browser?.SpeechRecognition??browser?.webkitSpeechRecognition;
 return typeof candidate==="function"?candidate:undefined;
}
export function speechErrorMessage(error:string){
 if(error==="not-allowed"||error==="service-not-allowed")return "Microfone não autorizado. No menu do site, abra Permissões → Microfone → Permitir. Confira também os ajustes do dispositivo ou digite.";
 if(error==="audio-capture")return "Microfone indisponível. Verifique o dispositivo.";
 if(error==="no-speech")return "Nenhuma fala detectada. Tente novamente ou digite.";
 if(error==="network")return "Reconhecimento de voz indisponível. Verifique a conexão ou digite.";
 return "Não foi possível reconhecer a fala. Tente novamente ou digite.";
}
