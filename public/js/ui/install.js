// Instalar como app: botão nativo onde o navegador oferece (Chrome, Edge, Android) e instruções onde não oferece (iPhone, iPad).
import { $, IN_FRAME } from '../util.js';
import { PLATFORM } from './shell.js';

export const APP_VERSION = '5.3.0';
let prompt = null;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const HOWTO = {
  ios: 'No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início". O JoyTune abre em tela cheia, como um app.',
  android: 'No Chrome, abra o menu (três pontos) e toque em "Instalar app" ou "Adicionar à tela inicial".',
  desktop: 'No Chrome ou no Edge, use o ícone de instalar no fim da barra de endereço.',
};

export function initInstall() {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; renderInstall(); });
  window.addEventListener('appinstalled', () => { prompt = null; renderInstall(); });
  const go = async () => {
    if (!prompt) return;
    prompt.prompt(); await prompt.userChoice.catch(() => {}); prompt = null; renderInstall();
  };
  $('#btn-install').addEventListener('click', go);
  $('#install-go').addEventListener('click', go);
  renderInstall();
}

export function renderInstall() {
  const can = !!prompt && !installed();
  $('#btn-install').hidden = !can;
  $('#install-go').hidden = !can;
  $('#install-status').textContent = installed() ? 'O JoyTune já está instalado neste aparelho.'
    : IN_FRAME ? 'Para instalar, abra o JoyTune no endereço próprio dele (joytune.pages.dev).'
    : can ? 'Instale para abrir pelo ícone, em tela cheia e sem internet.' : HOWTO[PLATFORM];
  const offline = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
  $('#install-offline').textContent = offline ? 'Funciona sem internet: o app inteiro já está guardado neste aparelho.' : 'Depois da primeira visita, o app passa a funcionar sem internet.';
  $('#install-version').textContent = `Versão ${APP_VERSION}`;
}
