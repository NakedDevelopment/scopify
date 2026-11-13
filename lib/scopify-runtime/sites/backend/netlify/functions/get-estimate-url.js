// Netlify Function: Generate Pre-filled Scopify URL
// Called by AI assistants to create deep links for homeowners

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
    const data = JSON.parse(event.body);
    
    // Base URL for Scopify app
    // Replit: APP_URL overrides the old Netlify host.
    const baseUrl = (process.env.APP_URL || 'https://stately-lollipop-4badb0.netlify.app').replace(/\/+$/, '') + '/';
    
    // Build query parameters from provided data
    const params = new URLSearchParams();
    
    // Property Information (all optional)
    if (data.name) params.append('name', data.name);
    if (data.email) params.append('email', data.email);
    if (data.phone) params.append('phone', data.phone);
    if (data.zip) params.append('zip', data.zip);
    if (data.yearBuilt) params.append('yearBuilt', data.yearBuilt);
    if (data.foundation) params.append('foundation', data.foundation);
    if (data.construction) params.append('construction', data.construction);
    if (data.stories) params.append('stories', data.stories);
    if (data.bedrooms) params.append('bedrooms', data.bedrooms);
    if (data.fullBaths) params.append('fullBaths', data.fullBaths);
    if (data.halfBaths) params.append('halfBaths', data.halfBaths);
    if (data.painPoints) params.append('painPoints', data.painPoints);
    if (data.goals) params.append('goals', data.goals);
    
    // Build the complete URL
    const fullUrl = params.toString() ? `${baseUrl}?${params.toString()}` : baseUrl;
    
    // Return the URL
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ 
        success: true,
        url: fullUrl,
        message: 'Pre-filled URL generated successfully'
      })
    };

  } catch (error) {
    console.error('Error generating URL:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        success: false,
        error: 'Failed to generate URL',
        details: error.message 
      })
    };
  }
};
