const hubspot = require('../../../../hubspot.cjs');

// Initialize HubSpot client
const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

// CORS headers
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

exports.handler = async (event, context) => {
  // Handle preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: ''
    };
  }

  // Only allow POST
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed' })
    };
  }

  try {
    const { email } = JSON.parse(event.body);
    
    if (!email) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Email is required' })
      };
    }

    console.log(`Checking access for email: ${email}`);

    // Search for contact in HubSpot
    const searchResponse = await hubspotClient.crm.contacts.searchApi.doSearch({
      filterGroups: [{
        filters: [{
          propertyName: 'email',
          operator: 'EQ',
          value: email
        }]
      }],
      properties: ['email'],
      limit: 1
    });

    // FREE MODEL: If contact exists in HubSpot, they have access (returning user)
    if (searchResponse.results && searchResponse.results.length > 0) {
      console.log('Contact found - returning user with access');
      
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ 
          hasAccess: true,
          contactExists: true 
        })
      };
    }

    // New user - no contact found yet
    console.log('No contact found - new user');
    
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ 
        hasAccess: false,
        contactExists: false 
      })
    };

  } catch (error) {
    console.error('Error checking access:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        error: 'Failed to check access',
        details: error.message 
      })
    };
  }
};
