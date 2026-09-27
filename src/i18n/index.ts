import { useEffect, useState } from "react";
import { SettingsRepository } from "../repositories";
import type { Language } from "../types";

const strings = {
  en: {
    report: "Report a problem",
    widgetTitle: "Tell us what went wrong",
    title: "Short title",
    description: "What happened?",
    impact: "Impact",
    capture: "Include a screenshot",
    captureNow: "Capture visible page",
    annotate: "Click the screenshot to mark the problem",
    removeScreenshot: "Remove screenshot",
    screenshotPreview: "Screenshot preview",
    privacy:
      "We send the page URL, browser, operating system and screen size. Passwords and private fields are always hidden.",
    send: "Send report",
    thanks: "Report sent. Thank you!",
    received: "Report received",
    saved: "Reference saved to your local dashboard.",
    done: "Done",
    cancel: "Cancel",
    titlePlaceholder: "e.g. Checkout button does nothing",
    descriptionPlaceholder: "Tell us what you expected and what happened...",
  },
  pt: {
    report: "Relatar um problema",
    widgetTitle: "Conte o que deu errado",
    title: "Título curto",
    description: "O que aconteceu?",
    impact: "Impacto",
    capture: "Incluir captura de tela",
    captureNow: "Capturar página visível",
    annotate: "Clique na captura para marcar o problema",
    removeScreenshot: "Remover captura",
    screenshotPreview: "Prévia da captura de tela",
    privacy:
      "Enviamos a URL, navegador, sistema operacional e tamanho da tela. Senhas e campos privados são sempre ocultos.",
    send: "Enviar relatório",
    thanks: "Relatório enviado. Obrigado!",
    received: "Relatório recebido",
    saved: "Referência salva no seu painel local.",
    done: "Concluir",
    cancel: "Cancelar",
    titlePlaceholder: "Ex.: O botão de pagamento não funciona",
    descriptionPlaceholder: "Conte o que esperava e o que aconteceu...",
  },
} as const;

export const dashboardStrings = {
  en: {
    overview: "Overview",
    reports: "Reports",
    projects: "Projects",
    demo: "Demo",
    settings: "Settings",
    back: "Back to site",
    greeting: "Good morning, Alex.",
    overviewDescription: "Here's what needs your attention today.",
    testWidget: "Test the widget",
    reportsTitle: "Bug reports",
    reportsDescription:
      "Everything your clients found, with the context to fix it.",
    projectsTitle: "Your projects",
    projectsDescription: "Install and configure BugCue for each client site.",
    settingsTitle: "Workspace settings",
    settingsDescription: "Manage preferences for your local BugCue workspace.",
    projectCount: "Projects",
    newReports: "New reports",
    investigating: "Investigating",
    resolved: "Resolved / closed",
    recentReports: "Recent reports",
    recentDescription: "Latest issues across all projects",
    viewAll: "View all",
    priorityBreakdown: "Priority breakdown",
    priorityDescription: "Open reports by impact",
    healthy: "Workspace is healthy",
    healthyDescription: "No report limits reached this month.",
    newProject: "New project",
    searchReports: "Search by title or ID...",
    allProjects: "All projects",
    allStatuses: "All statuses",
    allPriorities: "All priorities",
    noMatchingReports: "No matching reports",
    clearFilters: "Try clearing one of your filters.",
    interfaceLanguage: "Interface language",
    languageDescription: "Choose the language used by the dashboard.",
    privacyDefaults: "Privacy defaults",
    privacyDescription:
      "Password fields, cookies, tokens, request bodies, and marked private elements are never collected.",
    savePreferences: "Save preferences",
    saved: "Saved",
  },
  pt: {
    overview: "Visão geral",
    reports: "Relatórios",
    projects: "Projetos",
    demo: "Demonstração",
    settings: "Configurações",
    back: "Voltar ao site",
    greeting: "Bom dia, Alex.",
    overviewDescription: "Veja o que precisa da sua atenção hoje.",
    testWidget: "Testar o widget",
    reportsTitle: "Relatórios de bugs",
    reportsDescription:
      "Tudo que seus clientes encontraram, com o contexto para corrigir.",
    projectsTitle: "Seus projetos",
    projectsDescription:
      "Instale e configure o BugCue para cada site de cliente.",
    settingsTitle: "Configurações do workspace",
    settingsDescription: "Gerencie as preferências do seu workspace local.",
    projectCount: "Projetos",
    newReports: "Novos relatórios",
    investigating: "Em investigação",
    resolved: "Resolvidos / fechados",
    recentReports: "Relatórios recentes",
    recentDescription: "Problemas mais recentes de todos os projetos",
    viewAll: "Ver todos",
    priorityBreakdown: "Distribuição por prioridade",
    priorityDescription: "Relatórios abertos por impacto",
    healthy: "O workspace está saudável",
    healthyDescription: "Nenhum limite de relatórios foi atingido neste mês.",
    newProject: "Novo projeto",
    searchReports: "Buscar por título ou ID...",
    allProjects: "Todos os projetos",
    allStatuses: "Todos os status",
    allPriorities: "Todas as prioridades",
    noMatchingReports: "Nenhum relatório encontrado",
    clearFilters: "Tente remover um dos filtros.",
    interfaceLanguage: "Idioma da interface",
    languageDescription: "Escolha o idioma usado pelo painel.",
    privacyDefaults: "Privacidade padrão",
    privacyDescription:
      "Senhas, cookies, tokens, corpos de requisições e elementos privados marcados nunca são coletados.",
    savePreferences: "Salvar preferências",
    saved: "Salvo",
  },
} as const;

export function useLocale(forcedLanguage?: Language) {
  const [savedLanguage, setSavedLanguage] = useState(
    SettingsRepository.get().language,
  );
  useEffect(() => {
    const update = () => setSavedLanguage(SettingsRepository.get().language);
    window.addEventListener("bugcue:data", update);
    return () => window.removeEventListener("bugcue:data", update);
  }, []);
  const language = forcedLanguage ?? savedLanguage;
  const setLanguage = (value: Language) => {
    SettingsRepository.save({ language: value });
    setSavedLanguage(value);
  };
  return {
    language,
    setLanguage,
    t: strings[language],
    dashboard: dashboardStrings[language],
  };
}
