import { OFFLINE_SAMPLE_IMAGES } from './offlineSampleAssets';

export const initialDocumentContent = `
<h1 style="text-align: center; color: #185abd; margin-bottom: 4px;">ANNUAL STRATEGIC REPORT &amp; TECHNOLOGY ROADMAP</h1>
<p style="text-align: center; color: #595959; font-size: 14px; margin-top: 0px;"><em>Prepared by Executive Strategy Group &bull; Version 4.2 &bull; Confidential</em></p>

<hr />

<h2 style="color: #2b579a;">1. Executive Summary</h2>
<p>This strategic document outlines our key technological advancements, operational milestones, and investment priorities for the upcoming fiscal cycle. Over the preceding four quarters, our teams have achieved an exceptional <strong>34% increase</strong> in cloud deployment velocity while maintaining a <mark style="background-color: #fef08a;">99.98% reliability uptime SLA</mark>.</p>

<p style="text-align: center;"><img src="${OFFLINE_SAMPLE_IMAGES.office}" alt="Industrial Engineering and Safety Operations" data-alignment="center" style="width: 100%; max-width: 100%; border-radius: 6px;" /></p>

<blockquote>
  <p><strong>Strategic Mandate:</strong> "Empowering cross-functional teams with modern collaboration infrastructure remains the single highest leverage investment for sustained organizational growth."</p>
</blockquote>

<h2 style="color: #2b579a;">2. Performance Metrics &amp; Operational Review</h2>
<p>The comparative analysis across enterprise business units demonstrates strong quarterly returns across all primary KPIs:</p>

<table style="width: 100%;">
  <thead>
    <tr>
      <th style="background-color: #e8f0fe; color: #1a73e8;"><strong>Initiative</strong></th>
      <th style="background-color: #e8f0fe; color: #1a73e8;"><strong>Target Q3</strong></th>
      <th style="background-color: #e8f0fe; color: #1a73e8;"><strong>Delivered Q4</strong></th>
      <th style="background-color: #e8f0fe; color: #1a73e8;"><strong>Status</strong></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Cloud Infrastructure Migration</td>
      <td>85.0%</td>
      <td><strong>94.2%</strong></td>
      <td><span style="color: #16a34a;">Completed</span></td>
    </tr>
    <tr>
      <td>Security Compliance (SOC2 Type II)</td>
      <td>100%</td>
      <td><strong>100%</strong></td>
      <td><span style="color: #16a34a;">Certified</span></td>
    </tr>
    <tr>
      <td>API Latency Reduction</td>
      <td>&lt; 150ms</td>
      <td><strong>92ms</strong></td>
      <td><span style="color: #16a34a;">Exceeded</span></td>
    </tr>
    <tr>
      <td>Customer Satisfaction (CSAT)</td>
      <td>4.5 / 5.0</td>
      <td><strong>4.8 / 5.0</strong></td>
      <td><span style="color: #16a34a;">Optimal</span></td>
    </tr>
  </tbody>
</table>

<h2 style="color: #2b579a;">3. Key Implementation Objectives</h2>
<p>Key delivery phases prioritized by the engineering leadership committee:</p>

<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Complete global multi-region edge caching deployment</p></div></li>
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Finalize automated regression testing suite</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Roll out unified single sign-on (SSO) gateway for third-party vendors</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Publish updated governance and incident response playbook</p></div></li>
</ul>

<h2 style="color: #2b579a;">4. Notes &amp; Recommendations</h2>
<p>For additional details regarding technical specifications or resource allocation, consult the architecture documentation repository or contact the project management office.</p>

<p style="text-align: right; color: #64748b; font-size: 13px;"><em>Approved by: Chief Technology Officer &bull; September 2026</em></p>
`;
