describe('Summary page: submitting the report', () => {
    const earlierAnswers = {
        noiseType: 'construction',
        howLong: 'days',
        description: 'Drilling from 7am',
    };

    let reporter: { firstName: string; lastName: string; email: string };

    beforeEach(() => {
        // Start on the Summary page as if every earlier step was completed.
        cy.fixture('reporter').then((details) => {
            reporter = details;
            cy.visitWithState('/summary', { ...earlierAnswers, yourDetails: reporter });
        });
    });

    it('sends every answer to the API and shows the case reference', () => {
        // Stub the API so the case reference is predictable.
        cy.intercept('POST', '/api/SubmitCase', {
            statusCode: 201,
            body: { caseReference: 'NR-TEST1234' },
        }).as('submitCase');

        // The summary lists the answers before anything is sent.
        cy.contains('label', 'Noise Type').should('contain.text', 'Construction');
        cy.contains('label', 'Duration').should('contain.text', 'Several days');
        cy.contains('label', 'First Name').should('contain.text', reporter.firstName);

        cy.contains('button', 'Submit').click();

        // One payload combining the answers from all three earlier pages.
        cy.wait('@submitCase').its('request.body').should('deep.equal', {
            ...reporter,
            ...earlierAnswers,
        });

        cy.location('pathname').should('eq', '/confirmation');
        cy.contains('h2', 'Report submitted').should('be.visible');
        cy.get('[data-cy="case-reference"]').should('have.text', 'NR-TEST1234');
    });

    it('disables the button while the request is in flight', () => {
        cy.intercept('POST', '/api/SubmitCase', {
            statusCode: 201,
            body: { caseReference: 'NR-SLOW0001' },
            delay: 1000, // hold the response back so the loading state is visible
        }).as('submitCase');

        cy.contains('button', 'Submit').click();

        cy.contains('button', 'Submitting...').should('be.disabled');
        cy.wait('@submitCase');
        cy.location('pathname').should('eq', '/confirmation');
    });

    it('shows the not found page if the server fails', () => {
        // Current behaviour: a failed submit sends the user to the 404 page (see useSubmitReport.ts).
        cy.intercept('POST', '/api/SubmitCase', { statusCode: 500 }).as('submitCase');

        cy.contains('button', 'Submit').click();
        cy.wait('@submitCase');

        cy.contains('h1', '404 - Page Not Found').should('be.visible');
    });
});
