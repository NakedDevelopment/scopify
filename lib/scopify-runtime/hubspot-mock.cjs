/** Minimal HubSpot client stub for unit tests — no live API calls. */
function createHubspotMock(handlers = {}) {
  const deals = handlers.deals || {};
  const contacts = handlers.contacts || [];
  return {
    crm: {
      deals: {
        basicApi: {
          async getById(id, _props) {
            const d = deals[id];
            if (!d) {
              const err = new Error('not found');
              err.statusCode = 404;
              throw err;
            }
            return { id, properties: { ...d } };
          },
        },
        searchApi: {
          async doSearch(req) {
            if (handlers.searchDeals) return handlers.searchDeals(req);
            return { results: [] };
          },
        },
      },
      contacts: {
        searchApi: {
          async doSearch(req) {
            if (handlers.searchContacts) return handlers.searchContacts(req);
            const email = req?.filterGroups?.[0]?.filters?.[0]?.value;
            const match = contacts.find((c) => c.email === email);
            return {
              results: match
                ? [{ properties: { email: match.email, phone: match.phone, firstname: match.firstname || '' } }]
                : [],
            };
          },
        },
      },
    },
  };
}

module.exports = { createHubspotMock };