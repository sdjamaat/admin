import React, { useState } from "react"
import { Card, Collapse, Modal, Form, Input, InputNumber, Switch, Checkbox, Tag } from "antd"
import { Row, Col, Button } from "react-bootstrap"
import styled from "styled-components"
import { httpsCallable } from "firebase/functions"
import { functions } from "../../../../lib/firebase"
import { onFinishFailed } from "../../../../functions/forms"
import CustomMessage from "../../../custom-message"
import { ADMIN_PERMISSIONS } from "../admin-permissions"
const { Panel } = Collapse
const { confirm } = Modal

const showUserDeleteModal = (user: any) => {
  confirm({
    title: `Delete the account for ${user.firstname} ${user.lastname}?`,
    content: (user.familyhead
      ? "This person is a head of family. Deleting them also deletes their family record (address, members and FMB enrollment). This cannot be undone."
      : "Their login and profile are deleted. Their slot in the family stays, so they can be invited again. This cannot be undone.") +
      (user.isAdmin ? " Their admin access is removed too." : ""),
    okText: "Delete",
    okType: "danger",
    onOk: async () => {
      try {
        await httpsCallable(functions, "deleteUserAccount")({ uid: user.uid })
        CustomMessage("success", `Deleted ${user.firstname} ${user.lastname}`)
      } catch (error: any) {
        CustomMessage("error", error.message, 6)
      }
    },
  })
}

const permissionsToList = (permissions: any = {}) =>
  ADMIN_PERMISSIONS.filter(p => permissions[p.key] === true).map(p => p.key)

const EditUserModal = ({ open, user, setVisible, adminRecord, canEditAdminAccess }: any) => {
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const isAdmin = Form.useWatch("isAdmin", form)

  const onFinish = async ({ isAdmin, adminPermissions, ...values }: any) => {
    setSaving(true)
    try {
      await httpsCallable(functions, "updateUserAccount")({ uid: user.uid, ...values })

      if (canEditAdminAccess) {
        const wasAdmin = !!adminRecord
        const before = permissionsToList(adminRecord?.permissions).sort().join()
        const after = [...(adminPermissions || [])].sort().join()
        if (isAdmin !== wasAdmin || (isAdmin && before !== after)) {
          const permissions = Object.fromEntries(
            (adminPermissions || []).map((key: string) => [key, true])
          )
          await httpsCallable(functions, "setAdminAccess")({ uid: user.uid, admin: isAdmin, permissions })
        }
      }
      CustomMessage("success", "Account updated")
      setVisible(false)
    } catch (error: any) {
      CustomMessage("error", error.message, 6)
    }
    setSaving(false)
  }

  const onCancel = () => {
    form.resetFields()
    setVisible(false)
  }

  return (
    <Modal
      title={`Edit ${user.firstname} ${user.lastname}`}
      open={open}
      onOk={() => form.submit()}
      onCancel={onCancel}
      okText="Save changes"
      confirmLoading={saving}
      width={600}
      destroyOnClose
    >
      <EditFormWrapper>
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          onFinish={onFinish}
          onFinishFailed={() => onFinishFailed(form)}
          initialValues={{
            ...user,
            isAdmin: !!adminRecord,
            adminPermissions: adminRecord
              ? permissionsToList(adminRecord.permissions)
              : ["manage_user_accounts"],
          }}
          preserve={false}
        >
          <div className="grid two">
            <Form.Item name="firstname" label="First name" rules={[{ required: true, whitespace: true, message: "Enter a first name" }]}>
              <Input />
            </Form.Item>
            <Form.Item name="lastname" label="Last name" rules={[{ required: true, whitespace: true, message: "Enter a last name" }]}>
              <Input />
            </Form.Item>
          </div>

          <Form.Item
            name="email"
            label="Email"
            extra="Changing this also changes the email they log in with."
            rules={[{ required: true, type: "email", message: "Enter a valid email" }]}
          >
            <Input />
          </Form.Item>

          <div className="grid three">
            <Form.Item name="its" label="ITS #" rules={[{ required: true, message: "Enter an ITS #" }]}>
              <InputNumber style={{ width: "100%" }} controls={false} />
            </Form.Item>
            <Form.Item name="phone" label="Phone" rules={[{ required: true, message: "Enter a phone number" }]}>
              <InputNumber style={{ width: "100%" }} controls={false} />
            </Form.Item>
            <Form.Item
              name="yob"
              label="Year of birth"
              rules={[{ required: true, pattern: /^\d{4}$/, message: "Enter a 4-digit year" }]}
            >
              <Input inputMode="numeric" maxLength={4} />
            </Form.Item>
          </div>

          {canEditAdminAccess && (
            <div className={`admin-box${isAdmin ? " on" : ""}`}>
              <div className="admin-header">
                <div>
                  <div className="admin-title">Admin access</div>
                  <div className="muted">
                    Lets them log in to the admin panel with their website email and password.
                  </div>
                </div>
                <Form.Item name="isAdmin" valuePropName="checked" noStyle>
                  <Switch aria-label="Admin access" />
                </Form.Item>
              </div>

              {isAdmin && (
                <Form.Item
                  name="adminPermissions"
                  className="modules"
                  rules={[{ required: true, type: "array", min: 1, message: "Pick at least one module" }]}
                >
                  <Checkbox.Group>
                    {ADMIN_PERMISSIONS.map(p => (
                      <Checkbox key={p.key} value={p.key}>
                        <span className="module-label">{p.label}</span>
                        <span className="muted">{p.description}</span>
                      </Checkbox>
                    ))}
                  </Checkbox.Group>
                </Form.Item>
              )}
            </div>
          )}
        </Form>
      </EditFormWrapper>
    </Modal>
  )
}

const EditFormWrapper = styled.div`
  padding-top: 0.5rem;

  .grid {
    display: grid;
    column-gap: 1rem;
  }
  .grid.two {
    grid-template-columns: 1fr 1fr;
  }
  .grid.three {
    grid-template-columns: 1fr 1fr 1fr;
  }
  @media (max-width: 575px) {
    .grid.two,
    .grid.three {
      grid-template-columns: 1fr;
    }
  }

  .ant-form-item {
    margin-bottom: 1rem;
  }
  .ant-form-item-extra {
    margin-top: 0.15rem;
    padding-bottom: 0.25rem;
  }

  .muted {
    display: block;
    color: rgba(0, 0, 0, 0.5);
    font-size: 0.9rem;
    line-height: 1.35;
  }

  .admin-box {
    margin: 0.5rem 0 0.75rem;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    background: #fafafa;
    transition: border-color 0.2s, background 0.2s;
  }
  .admin-box.on {
    border-color: #adc6ff;
    background: #f5f8ff;
  }
  .admin-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.9rem 1rem;
  }
  .admin-title {
    font-weight: 600;
    font-size: 1rem;
  }
  .ant-switch {
    flex-shrink: 0;
  }
  .ant-switch:focus {
    outline: none;
  }

  .modules {
    margin: 0;
    padding: 0 1rem 0.9rem;
  }
  .modules .ant-checkbox-group {
    display: flex;
    flex-direction: column;
    width: 100%;
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
  }
  .modules .ant-checkbox-wrapper {
    margin: 0;
    padding: 0.6rem 0.8rem;
    align-items: flex-start;
  }
  .modules .ant-checkbox-wrapper + .ant-checkbox-wrapper {
    border-top: 1px solid #f0f0f0;
  }
  .modules .ant-checkbox {
    margin-top: 0.2rem;
  }
  .module-label {
    display: block;
  }
`

const SingleAccountCard = ({ user, adminRecord, canManageAdmins, isCurrentUser }: any) => {
  const [editVisible, setEditVisible] = useState(false)

  return (
    <SingleAccountCardWrapper>
      <Card
        style={{ marginBottom: "1rem" }}
        bodyStyle={{
          paddingTop: "1rem",
          paddingBottom: "1rem",
        }}
      >
        <h5>
          {user.firstname} {user.lastname}
          {adminRecord && (
            <Tag color="geekblue" style={{ marginLeft: ".5rem", verticalAlign: "middle" }}>
              Admin
            </Tag>
          )}
        </h5>
        <p>{user.email}</p>
        <Collapse style={{ padding: "-10px" }}>
          <Panel header="Details" key="1">
            <ul style={{ paddingLeft: "1.6rem", marginBottom: ".5rem" }}>
              <li>Head of Family: {user.familyhead ? "Yes" : "No"}</li>
              <li>ITS: {user.its}</li>
              <li>Phone: {user.phone}</li>
              <li>YOB: {user.yob}</li>
            </ul>
          </Panel>
        </Collapse>
        <Row style={{ marginTop: ".7rem" }}>
          <Col xs={6} className="btn-col">
            <Button
              variant="outline-danger"
              onClick={() => showUserDeleteModal({ ...user, isAdmin: !!adminRecord })}
            >
              Delete
            </Button>
          </Col>
          <Col xs={6}>
            <Button
              variant="outline-warning"
              onClick={() => setEditVisible(true)}
            >
              Edit
            </Button>
          </Col>
        </Row>
      </Card>
      {editVisible && (
        <EditUserModal
          open={editVisible}
          setVisible={setEditVisible}
          user={user}
          adminRecord={adminRecord}
          canEditAdminAccess={canManageAdmins && !isCurrentUser}
        />
      )}
    </SingleAccountCardWrapper>
  )
}

const SingleAccountCardWrapper = styled.div`
  .ant-collapse > .ant-collapse-item > .ant-collapse-header {
    padding-top: 0.3rem;
    padding-bottom: 0.3rem;
  }
  .ant-card {
    h5 {
      margin-bottom: 5px;
    }
    p {
      margin-bottom: 10px;
    }
  }

  .btn {
    font-size: 1.1rem;
    width: 100%;
    height: 2.2rem;
  }

  .btn-outline-success:hover {
    background-color: inherit !important;
    color: #28a745 !important;
  }

  .btn-outline-warning:hover {
    background-color: inherit !important;
    color: #ffc107 !important;
  }

  .btn-outline-secondary:hover {
    background-color: inherit !important;
    color: #6c757d !important;
  }

  .btn-outline-danger:hover {
    background-color: inherit !important;
    color: #dc3545 !important;
  }
`

export default SingleAccountCard
