// Run with Cypress after installing it and providing a seeded staging account.
// These tests are intentionally pending until a staging fixture and the UI are wired.
describe("Chef dashboard budget tiers", () => {
  beforeEach(() => {
    cy.intercept("POST", "**/app/api/generate", {
      statusCode: 202, body: {menu_id: "seeded-menu", status: "generating"}
    }).as("generation");
  });
  it.skip("300 EUR, 2 adults + 2 children: premium cards and no filler", () => {
    cy.visit("/app/chef");
    cy.get('[data-testid="weekly-budget"]').clear().type("300");
    cy.get('[data-testid="household-adults"]').select("2");
    cy.get('[data-testid="household-children"]').select("2");
    cy.get('[data-testid="generate"]').click();
    cy.get('[data-testid="recipe-card"][data-tier="premium"]').should("exist");
    cy.get('[data-testid="recipe-card"][data-quality="filler"]').should("not.exist");
    cy.get('[data-testid="basket-total"]').invoke("attr","data-cents").then(cents => {
      expect(Number(cents)).to.be.at.most(30000);
    });
  });
  it.skip("50 EUR never exceeds budget or disables exclusions", () => {
    cy.visit("/app/chef");
    cy.get('[data-testid="weekly-budget"]').clear().type("50");
    cy.get('[data-testid="exclude-salmon"]').check();
    cy.get('[data-testid="generate"]').click();
    cy.get('[data-testid="recipe-card"][data-ingredients*="salmon"]').should("not.exist");
    cy.get('[data-testid="basket-total"]').invoke("attr","data-cents").then(cents => {
      expect(Number(cents)).to.be.at.most(5000);
    });
  });
});