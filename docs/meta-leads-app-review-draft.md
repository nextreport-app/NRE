# Meta lead retrieval: App Review draft

Draft based on the user's Meta Support response. Verify all statements against the
configured production app and current feature before submission. This document is
not an approval or a submitted review.

## Use case description

NextReport is an advertiser reporting tool. We request leads_retrieval so an
authorized advertiser or their authorized agency can download existing Facebook
Page Instant Form submissions for a selected Meta lead-ad campaign and date range.
The export contains respondent-provided contact fields and custom form answers,
allowing the advertiser to follow up on the information requested by those people.

The user explicitly selects the form and requests a CSV download. We verify client,
ad account, campaign and Page/form access and include only submissions attributed
to the selected campaign. Form answers are processed for the requested export and
are not persisted in NextReport's database or a contact list. The downloaded file
is retained by the requesting user. NextReport does not subscribe users to marketing
lists, sell lead information, automatically contact respondents or modify ads.

We request ads_read, ads_management, business_management, pages_manage_ads,
pages_read_engagement and pages_show_list as the prerequisites specified for this
integration. Ads Management Standard Access must be configured separately. The
integration uses authenticated Graph GET requests, not write operations or webhooks.

## Workflow to demonstrate

1. Use an authorized test advertiser with access to the relevant Page and ad
   account, and a real campaign-attributed form submission. The current exporter
   excludes organic/unattributed submissions, including test-tool submissions
   lacking campaign attribution; do not promise they will appear.
2. Open Performance → Meta Ads, select the client, then the lead campaign card.
3. Open Connect or renew lead access and show the permission consent flow.
4. Return, load accessible forms, choose the form, and set preset/custom dates.
5. Download the CSV and demonstrate the expected fields using test data. Hide
   access tokens and real personal information in the screencast.

Use an app-role/test setup permitted by Meta for review preparation. If Meta still
rejects leads_retrieval as an invalid scope, resolve app configuration with Meta
before claiming this demonstration works. Customer-wide access requires the
appropriate review approval and user grants. The reviewer instructions must
identify the actual navigation, usable test account and required assets without
publishing credentials in this repository.

## Allowed-use boundary

Support limits usage to following up with people who submitted lead forms or
advertiser-authorized CRM retrieval. NextReport currently supplies an advertiser
export, not a CRM integration. Describe that honestly and ask Meta to confirm
eligibility if the reviewer requires a CRM use case. Do not relabel the product to
fit an unsupported use case. Document actual handling/retention accurately in the
application's privacy disclosures before submission.
