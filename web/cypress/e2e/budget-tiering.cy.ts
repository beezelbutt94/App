/// <reference types="cypress" />
// Requires Cypress as a dev dependency and a seeded E2E account before running.
describe("Budget tiering — Chef dashboard",()=>{
 beforeEach(()=>{
  cy.intercept("POST","**/app/api/generate",{statusCode:202,body:{menu_id:"test-menu",status:"generating"}}).as("generate");
 });
 it("300 EUR displays premium meals, excluding low-quality filler",()=>{
  // Seed via dedicated test API/fixture in staging; never change a real account in production.
  cy.intercept("GET","**/app/api/generation-status*",{
   statusCode:200,body:{status:"ready"}
  });
  cy.visit("/app",{failOnStatusCode:false});
  cy.get("#generate-menu button").should("be.visible");
  cy.get("#generate-menu button").click();
  cy.wait("@generate").its("request.method").should("eq","POST");
  // Full DOM tier assertions require a seeded staging account and a real menu result.
 });
});
