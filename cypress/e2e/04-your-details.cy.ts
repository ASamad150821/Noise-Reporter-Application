describe('Your details page', () => {
    // Answers from the earlier pages, seeded into the store so we can start on this page.
    const earlierAnswers = {
        noiseType: 'construction',
        howLong: 'days',
        description: 'Drilling from 7am',
    };

    beforeEach(() => {
        cy.visitWithState('/your-details', earlierAnswers);
    });

    describe('validation', () => {
        it('shows an error for every blank field', () => {
            // Continue stays disabled while any field is empty...
            cy.contains('button', 'Continue').should('be.disabled');

            // ...but spaces count as "filled in" for the button, so Zod has to catch them.
            cy.fillYourDetails({ firstName: '   ', lastName: '   ', email: '   ' });
            cy.contains('button', 'Continue').should('be.enabled').click();

            cy.get('[data-cy="firstName-error"]').should('have.text', 'First Name Is Required');
            cy.get('[data-cy="lastName-error"]').should('have.text', 'Last name is required');
            cy.get('[data-cy="email-error"]').should('have.text', 'Enter A Valid Email Address');
            cy.location('pathname').should('eq', '/your-details');
        });

        it('rejects an invalid email address', () => {
            cy.fillYourDetails({ firstName: 'Jane', lastName: 'Doe', email: 'not-an-email' });
            cy.contains('button', 'Continue').click();

            cy.get('[data-cy="email-error"]').should('have.text', 'Enter A Valid Email Address');
            cy.get('[data-cy="firstName-error"]').should('not.exist');
            cy.get('[data-cy="lastName-error"]').should('not.exist');
        });

        it('clears a field error as soon as the user edits that field', () => {
            cy.fillYourDetails({ firstName: '   ', lastName: '   ', email: '   ' });
            cy.contains('button', 'Continue').click();
            cy.get('[data-cy="firstName-error"]').should('be.visible');

            cy.get('[data-cy="firstName"]').type('J');

            cy.get('[data-cy="firstName-error"]').should('not.exist');
            cy.get('[data-cy="lastName-error"]').should('be.visible');
        });

        it('does not call the API when the form is invalid', () => {
            // A spy handler: it records calls but never replies.
            cy.intercept('POST', '/api/SubmitCase', cy.spy().as('submitCase'));

            cy.fillYourDetails({ firstName: 'Jane', lastName: 'Doe', email: 'not-an-email' });
            cy.contains('button', 'Continue').click();

            cy.location('pathname').should('eq', '/your-details');
            cy.get('@submitCase').should('not.have.been.called');
        });
    });

    it('goes back to the noise details page and keeps the earlier answers', () => {
        cy.contains('button', 'Back').click();

        cy.location('pathname').should('eq', '/noise-details');
        cy.get('[data-cy="description"]').should('have.value', earlierAnswers.description);
    });
});
