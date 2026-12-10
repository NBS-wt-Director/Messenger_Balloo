// Морзе-тикер подвала (тик. 1795677854 → остаток перенесён в 1796817226 B4).
//
// Проверяет в живом браузере то, что не видно в jsdom-тестах:
//  1) подвал рисует морзе-паттерн (точки/тире), а не читаемый текст;
//  2) левый тикер бежит к центру (класс --ltr), правый — тоже к центру (--rtl);
//  3) у дорожек реально включена анимация к центру, а не вправо, как было до фикса.
// Смена тикеров по `setNotification` покрыта юнит-тестом
// `src/__tests__/components/FooterMorseTicker.test.tsx` (store-приоритеты).

describe('Подвал: морзе-тикер (тик. 1796817226 B4)', () => {
  beforeEach(() => {
    cy.setCookie('balloo-cookie-consent', 'essential');
  });

  it('рисует морзе-паттерн, а не буквы', () => {
    cy.visit('/#/about-balloo');

    cy.get('.balloo-footer__ticker', { timeout: 20000 }).should('have.length', 2);
    cy.get('.balloo-footer__morse--dot').should('have.length.greaterThan', 0);
    cy.get('.balloo-footer__morse--dash').should('have.length.greaterThan', 0);

    // Внутри тикера нет читаемых букв: только <i> точки/тире
    cy.get('.balloo-footer__ticker').first().invoke('text').should('eq', '');
  });

  it('левый тикер — к центру (ltr), правый — к центру (rtl)', () => {
    cy.visit('/#/about-balloo');

    cy.get('.balloo-footer__ticker', { timeout: 20000 }).then(($t) => {
      expect($t.eq(0).hasClass('balloo-footer__ticker--ltr')).to.be.true;
      expect($t.eq(1).hasClass('balloo-footer__ticker--rtl')).to.be.true;
    });
  });

  it('у дорожек включена анимация к центру', () => {
    cy.visit('/#/about-balloo');

    cy.get('.balloo-footer__ticker--ltr .balloo-footer__ticker-track', { timeout: 20000 })
      .should('have.css', 'animation-name', 'balloo-morse-to-center-left');
    cy.get('.balloo-footer__ticker--rtl .balloo-footer__ticker-track')
      .should('have.css', 'animation-name', 'balloo-morse-to-center-right');
  });

  it('на мобильной ширине тикер на месте', () => {
    cy.viewport(360, 740);
    cy.visit('/#/about-balloo');

    cy.get('.balloo-footer', { timeout: 20000 }).should('be.visible');
    cy.get('.balloo-footer__ticker').should('have.length.at.least', 1);
  });
});
